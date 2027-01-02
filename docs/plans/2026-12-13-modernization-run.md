# Modernization run: one typed codebase for the website and the desktop app

> **Backend reopened, 2026-12-31.** The owner reopened D19 (the choice of backend). No backend is chosen. Where this plan names Supabase, it records the earlier choice.

**Status: Run 1 shipped as version 0.7.0 on 2026-12-21. Run 3 (the desktop app, #308) is proposed and not approved.** Written on 2026-12-13, amended on 2026-12-14, and split and re-measured on 2026-12-18. The tracking issue for Run 1 is #203 (modernization run). The text below is the plan as it stood before Run 1 started. [START-HERE.md](2026-12-13-modernization-run/START-HERE.md) is the record of how Run 1 was started.

**What changed on 2026-12-18.** Accounts left this plan and became [the accounts plan](2026-12-18-accounts.md), a separate effort with its own approval. This plan now covers two runs: Run 1 (web modernization) and Run 3 (desktop app). Five sections are new: the starting state as re-measured, the corrections stage R1.0 applies, the forecast in section 4c, the measured CI history in section 5.3, and tooling and packages in section 5b. Every other section is copied word for word from the plan at commit `ad7b961`. ["What changed on 2026-12-18"](#what-changed-on-2026-12-18), at the end, lists each difference.

**Supporting files:** [2026-12-13-modernization-run/](2026-12-13-modernization-run/README.md) holds the proof definitions, one workflow outline per stage, the state file template, the draft issues and the new backlog rows.

This plan turns the phase 1 editor into a maintainable, typed, modular codebase. That codebase serves the static website and a desktop app for Mac and Windows, and it leaves room for optional accounts. The DM has a working editor at every step. A later session executes the plan: Opus as the orchestrator, with scoped agents doing the work in workflows, in the shape of the [art and content run](2026-12-12-art-content-run.md).

## The short version for the owner

- **What you get.** The same editor, pixel for pixel, built from typed modules that a checker can verify. Then a desktop app.
- **What it costs.** [Section 4c](#4c-forecast-rebuilt-from-measurements-on-2026-12-18) gives hours, tokens and dollars for each stage, with the evidence.
- **Where it stops.** After the first three stages, with a go or no-go report built from measured costs. A "no" leaves better tests behind and nothing to undo.
- **How sure I am.** Medium that the first conversion steps are sound: the load-order gate still matches after the editor grew by a third, and a trial of three steps passed on 2026-12-18. Low for the sections that call each other both ways, which nobody has tried. Medium on the cost of the first slice. Low on the cost of everything after it, until stage R1.1 measures a real conversion.

**Correction, 2026-12-14:** Bird's-eye no longer loads three.js from a CDN. Since commit `01f96ad` (2026-12-13) it loads the copy in `prototypes/spike3d/vendor/`. Every row below that says "CDN" describes the state before that commit. D22 (Bird's-eye moves to the current npm three.js) is otherwise unchanged.

## How to read this plan

- **The owner** needs "Outcome", section 1 (before and after), section 6 (decisions and costs) and section 7 (reporting).
- **The orchestrator** needs "Ground rules", "Starting state", sections 4, 4b and 5, and the [workflows folder](2026-12-13-modernization-run/workflows/README.md).
- Every measured number carries the commit it was measured at. The orchestrator re-measures each one at the start line before relying on it.
- Confidence marks: **high** means measured or read in this repository; **medium** means read in current documentation through Context7 or a primary source; **low** means estimated or from a secondary source.

## What the owner decided, and what is still my reading

### Decided by the owner on 2026-12-13

These are settled. The run records them in [docs/TRANSITION.md](../TRANSITION.md) under "Settled on 2026-12-13", using the next free numbers. The last number today is 16 (D16, one early taste check). The art and content run may take more numbers first, so the numbers below are proposals.

| Proposed number | Decision | What it changes |
|---|---|---|
| D17 | The single-file download is no longer a goal. | It reverses "no build step" in [AGENTS.md](../../AGENTS.md) and the "Phase 1 stays one file" reasoning in [docs/HISTORY.md](../HISTORY.md). The 1,500,000-byte budget of D15 (size budget) becomes a bundle-size budget. |
| D18 | Modernize the phase 1 editor in place, with no React. Retire the phase 2 code and keep only what earns its place. | It changes the assumption behind D4 (phase 1 first): there is no later port to wait for. The four Phase 2 backlog rows close or change scope. |
| D19 | Backend reopened 2026-12-31. The backend is Supabase. Sign-in is by email link, Google or Discord. There are no passwords. | Run 2 builds on it. OD-17 (email code or link) asks one follow-up question about the email. |
| D20 | Sharing means a read-only share link to any saved map, which viewers can copy, plus favorites. A public gallery and sharing with named people are out of scope. | It covers [#81 (share any map as a link)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/81). |
| D21 | The desktop app works fully offline with no account. | Accounts stay optional everywhere. |
| D22 | Bird's-eye moves into the Vite project and upgrades from three.js r128 on a CDN to the current npm three.js. The visual add-ons are follow-on work. | Run 1, stage R1.8 (Bird's-eye). |
| No number | Pricing is undecided. | The run builds nothing that depends on it. Section 6 lists what each option needs. |

### Decided by the owner on 2026-12-14

| Proposed number | Decision | What it changes |
|---|---|---|
| D23 | Run 1 stops after stage R1.2 (spike). The owner then chooses to continue, to continue a smaller cut, or to stop, with measured costs in hand. The start date of the run is open. | Section 4 gains the go or no-go stop. The first slice, R1.0 to R1.2, is built to stand on its own. The first-person freeze and the content pause move from R1.1 to the go. |

### The owner's answers to the question batch, and how I read them

I asked four questions on 2026-12-13. One was answered. Three came back as questions. I quote all four, because the plan's shape rests on my reading of them.

| Question | The owner's words | My reading | Status |
|---|---|---|---|
| Can you try a Mac build yourself? | "I'm most interested in web first and Windows / Mac later. I have a Mac I can test on. I just want to make sure the architecture is aware of the future desktop goals" | Web comes first. The desktop app is a later run. Run 1 still proves the architecture against a desktop shell with a short throwaway trial. | Answered |
| One run or separate runs? | "Help me understand the size and scope of the art and content run and why this run is so much larger if most of what's there can be trusted." | Section 4 opens with the size comparison. I plan three runs with a release after each. | **My reading, not the owner's decision.** See open decision OD-1 (run shape) in section 6. |
| When will the outside accounts exist? | "It seems the first run just focused on the standalone web experience (the modernized version of the current solution)... Then a next stage would focus on the web access?" | Run 1 is the standalone web editor. Run 2 is accounts on the web. The outside accounts are needed only before Run 2. | **My reading.** It places accounts before the desktop app, which reverses the order in the brief. |
| Will you install Docker Desktop? | "Is podman sufficient?" | Very likely yes. Podman 5.8.3 is installed on the owner's PC. The Supabase CLI source tries Docker first and then Podman. Run 2 starts with a ten-minute check. | Answered with medium confidence; verified by reading the source, not by running it. |

Run 1 is identical under every answer to OD-1 (run shape). Approving Run 1 does not commit the owner to the shape of Runs 2 and 3. Each of those runs opens with a re-plan gate. Approving the first slice does not commit the owner to the rest of Run 1 either: the go or no-go stop comes after stage R1.2.

## Outcome

### Run 1: web modernization

Run 1 is done when every line below is true. Each line names its check. The list describes Run 1 carried to its end. The first slice ends earlier, at the go or no-go stop in section 4, which has its own short list.

1. The folder `legacy/` is gone. `git ls-files legacy` prints nothing.
2. The files `scripts/build-legacy.sh`, `scripts/sync-core.mjs` and `src/core/gridwalk-core.js` are gone, and so is the CI step "Generated core is in sync with legacy/".
3. Every source file under `src/` is TypeScript. `git ls-files "src/**/*.js" "src/**/*.tsx"` prints nothing.
4. `package.json` lists none of `react`, `react-dom`, `@react-three/fiber`, `pixi.js` and `zustand`.
5. `npm run check` passes. It runs the type check, the unit tests, the build, the bundle-size check and the dependency-rule check.
6. Generated maps are unchanged. `git diff --exit-code <start-sha> -- tests/fingerprints/generators.json` prints nothing.
7. Normal first person is unchanged. `npm run fp-ab` prints `60 identical, 0 different` against the frozen baseline.
8. The 16 reference screenshots in `e2e/reference/` match on Linux CI. The one planned exception is `q1-share-dialog.png`, which changes once in stage R1.1 (groundwork) and is refreshed after a look.
9. The in-app self-check passes in the browser tests, and its number of entries equals the count recorded at the start line (11 at `66fbcdc`). A browser check asserts both.
10. Bird's-eye runs on the npm three.js version in `package.json`, with no request to another origin. Its reference screenshots are accepted after the owner's taste stop.
11. Editor code reaches storage, files, the clipboard, new windows and the address bar only through `src/platform/`. `npm run check:deps` enforces it.
12. No browser test opens a `file://` address. `grep -rn "file://" e2e/*.cjs` finds no page load.
13. The site keeps its address during Run 1. `gridwalk.*` storage keys are unchanged, old generated-map share links open the same maps, and `/next/` and `/prototypes/spike3d/` redirect. OD-16 (the editor's address) may move the editor once, before any sign-in exists.
14. The documents in section 4, stage R1.11 (documents and release), are updated, and the release document and session report exist.

**Run 2 (accounts on the web) is now a separate plan.** Its outcome list is in [the accounts plan](2026-12-18-accounts.md#outcome). This plan keeps the name "Run 3" for the desktop app, so the stage names and the outline file names stay as they were.

### Run 3: desktop app

1. CI builds a Windows installer and a Mac app as artifacts. They are unsigned until the signing secrets exist.
2. The app works with the network off and with no account.
3. Open, Save and PNG export use native file dialogs. A `.json` map file opens through "Open with".
4. Bird's-eye opens in a second window with the network off.
5. Both platform adapters pass the same contract tests.
6. If Run 2 has shipped, desktop sign-in works by email code and through the system browser.

### Not outcomes of any run

Pricing, a store listing and payments. Legal text. The three.js visual add-ons. A public gallery. Sharing with named people.

## Ground rules

| Rule | Where it comes from |
|---|---|
| The DM has a working editor after every merge. A stage that cannot hold this stops. | The brief |
| Work on a branch, open a pull request, merge through the solo-repo merge check. | [AGENTS.md](../../AGENTS.md), the owner's `rules/solo-repo-merges.md` |
| A tag, a GitHub release and a site publish each need the owner's yes. | [docs/RELEASING.md](../RELEASING.md) |
| `pages.yml` publishes only when started by hand. No push trigger and no change to repository visibility without the owner's yes. | The brief |
| Nothing secret enters the repository. | The brief |
| No script starts installed Microsoft Edge. Browser checks use Playwright's own Chromium. | The owner's `rules/browser-checks.md` |
| No official D&D material. | AGENTS.md rule 1 |
| Every new dependency is compatible with AGPL-3.0-or-later. MIT, ISC, BSD and Apache-2.0 are fine. | AGENTS.md, "License" |
| Saves stay loadable, generators stay deterministic, every edit is an op. | AGENTS.md rules 2, 3 and 5 |
| Conversion pull requests change no behaviour. A bug found on the way is recorded and fixed later in its own pull request. | This plan, section 4 |
| `_local/` is never committed. Session logs go in `_local/_session-logs/`. | AGENTS.md |
| Art and content work pauses from a go until the conversions of stage R1.6 are merged. The first slice needs no pause. This is an ask of the owner: OD-18 (content pause). | This plan, section 4.1 |
| A pull request that waits for the owner's yes is named in every short report, with what it holds up. | This plan, section 4.1 |

## Starting state, re-measured on 2026-12-18

Measured on `main` at commit `ad7b961`, after the art and content run closed and version 0.6.0 was released. A Sonnet agent ran each command, and I re-ran the size, count and gate commands myself. The full record, with every command, is the reference check (`_local/research/2026-12-modernization-and-accounts/modernization/checks/reference-check.md`, on the owner's PC only). Confidence is high for the rows below.

| Fact | On 2026-12-13 | On 2026-12-18 | What it changes |
|---|---|---|---|
| Editor source in `legacy/` | 708,337 bytes, 8,271 lines | 957,564 bytes, 11,615 lines | 35 percent more code to move and to type |
| Largest sections | `07-ui` 138,549 bytes, then `04-render2d` 133,468 | `04-render2d` 209,803, `05-raycaster` 160,753, `07-ui` 159,942, `06-generators` 125,503, `01-model` 107,753 | Render2D is now the largest file, and S1 moves it |
| Generated core | 2,231 lines | 3,071 lines | C1 removes about 3,070 lines |
| Bird's-eye page | 1,270 lines | 2,630 lines, 255,363 bytes | Stage R1.8 is about twice the size it was planned at |
| Bird's-eye test scripts | 7 | 11 files, 1,507 lines | BE0 moves more checks |
| Unit tests | 12 files | 17 files, 340 tests, all passing | Three of them read files the run moves |
| Browser scripts for the editor | 13 | 23, all listed in `e2e/run-suite.cjs` | G3 edits 23 files, not 13 |
| Reference screenshots | 16 | 18 | Every "16" in the plan and the outlines reads 18 |
| Self-check entries | 11, called by five scripts | 13, called by six scripts | Proof P4 compares against 13 |
| Pinned generator maps | 104 | 104 in `generators.json`, and 54 more in `settings-new.json` | Proof P1 must cover both files |
| Map sweep | 2,526 maps | 3,354 maps in the unit test; `gen-ab` covers the 2,526 of the base settings | |
| App version | 0.5.1 | 0.6.0, released | The start condition of R1.0 holds |
| Issue #103 (art and content run) | Open | Closed on 2026-12-15 | The start condition of R1.0 holds |
| Issue #98 (Bird's-eye lighting) | Assumed shipped | Still open; #99, #100 and #101 are closed | BE0's inventory decides what "shipped" means |
| Load-order gate | Four lines in the golden file | The same four lines | The run's central assumption still holds |
| Tool versions | Node 22.23.5, Vite 8.4.1, TypeScript 7.0.2, Vitest 5.1.2, Playwright 1.65.2 | The same in the lockfile | Section 5b explains the TypeScript 7.1 bump |
| Open pull requests | None that touch the editor | #150 (Dependabot, `package.json`) and #170 (backlog document) | CI-3 in section 5.3 |

**What the load-order gate does and does not tell you.** The editor grew by a third, and the gate still prints the same four lines. So the sections still depend on each other in the way the conversion order assumes. The gate says nothing about effort, and the forecast in section 4c is where the growth is priced.

**What was not re-measured.** The count of about 113 members that sections call on each other, which T0 (shared types) relies on. The Editor section has gained tools since, so the count is probably higher. Stage R1.0 measures it. `npm run e2e`, `npm run fp-ab` and `npm run gen-ab` were not run for this check.

### Corrections to the stage text and the outlines

The stage text and the outlines were written on 2026-12-13 and 2026-12-14 and are copied unchanged. The reference check of 2026-12-18 found six places where an agent that followed them literally would fail a proof or hit a limit. The trial found two more. A review by GPT Astra on the same day found two more and sharpened two.

**How an agent meets these.** An agent reads its outline, not this plan. The promotion therefore copies this section and the three after it into the workflows folder, as the file `amendments-2026-12-18.md`. It also puts a pointer to that file at the top of every outline, of the proofs, of the state template and of the issue drafts. Where an amendment and an outline disagree, the amendment wins.

| Id | Where | What is wrong | The correction |
|---|---|---|---|
| X-1 | C1 (core first) | `tests/pack-sewers.test.ts` reads `legacy/06-generators.js` as text. C1 moves that file, so `npm test` fails. | C0 changes the test to read the file through one helper that knows the new path. C1 lists the test among its files. |
| X-2 | S1 (Render2D) and BE1 (lift Bird's-eye to modules) | `tests/viewer-parchment.test.ts` reads `legacy/04-render2d.js` and `prototypes/spike3d/index.html` as text. | The same helper. S1 and BE1 each list the test among their files. |
| X-3 | C1 and T11 (types complete) | `scripts/gen-ab.mjs` loads the one generated file `src/core/gridwalk-core.js` at an old commit. C1 turns that file into four re-export lines, and T11 deletes it. `AGENTS.md` requires `gen-ab`. Today a map that throws on both sides counts as equal when the two error names match, so a missing export could pass as 2,526 equal maps. | C1 teaches `gen-ab` to build the core at each commit with the bundler before it compares. It names the entry to load for each layout: the generated file before C1, the re-export file after it, and the TypeScript entry after T11. A failure to load either side, or a missing export, is an error of the tool and stops the comparison. `gen-ab` joins [proofs.md](2026-12-13-modernization-run/proofs.md) beside proof P1. |
| X-4 | BE1 | The rule "edit no other file outside lane B" names five outside files. At least five more depend on the old page path or on `vendor/three.min.js`: three `e2e/editor-*.cjs` scripts, one unit test and the add-content skill. BE4 also omits the `vendor/` folder from its deletions. | BE0's scout lists every file that names `prototypes/spike3d/`. BE1's file list is that list. BE4 deletes `vendor/` and its line in `scripts/build-site.mjs`. |
| X-5 | F2 (the flip) and G4 | One CI job would run the browser suite against both builds, then `fp-ab`. The Chromium step would take about 26 minutes against a 20-minute limit. | CI-1 and CI-2 in section 5.3: shard the jobs first, and give `fp-ab` and the second build their own jobs. |
| X-6 | G3 and outcome 12 | The check "no editor script loads a `file://` page" is a search for the text `file://`. Four scripts build the address with `pathToFileURL` and would pass the search unchanged. | The check becomes a test: the shared browser helper refuses any address whose scheme is `file:`, however the address was built, apart from the four checks that X-8 and X-9 name. The two scripts that route a made-up test host keep working, and G3 points their routes at the local server. G3 covers all 23 scripts. |
| X-7 | Every proof that compares pixels on the owner's PC: P3 run locally, F2's build-against-build screenshots, proof B1 | With GPU drawing, two runs of one build give different pixels on this PC. The trial of 2026-12-18 measured it. | A local pixel comparison starts the browser with software drawing, through one option in the shared browser helper. The frame-hash checks are preferred where they exist. The reference screenshots are still compared on Linux CI only. |
| X-8 | G3 | Three checks assert how a `file://` page behaves: one in `editor-fp-modes.cjs` counts network requests, and two in `editor-prebuilts-firstperson.cjs` expect a share link to point at the public site. Over HTTP they fail by design. | G3 leaves the three checks as they are and names them in the shared helper among the only checks that may open a `file:` address. The one-file editor opened from disk is still the product through the first slice, so its checks stay. G3 adds a version of each for a page served over HTTP. F3 retires the three. Outcome 12 therefore holds from F3, not from G3. A "keep" answer to OD-12 (one-file copy) changes this, and finding V-9 below says what that answer needs first. |
| X-9 | G3, F2 and F3 | `e2e/editor-fp-detail.cjs` proves that High textures match Normal ones. It reads the built one-file editor, replaces two anchors in its text, writes two temporary HTML files and opens them with a literal `file://` address. X-8 did not name it. A Vite bundle has no such anchors to replace. | G3 leaves this check alone and names it as the fourth `file:` exception. It keeps testing the one-file build through the first slice. F2 gives texture parity a test hook in the source, in place of the text patch, and proves that a planted texture change fails against the Vite build. Only then may F3 retire the old check. F2 also confirms that `scripts/fp-ab.cjs`, which patches the built file in the same way, finds its anchors in the Vite build or fails loudly. |
| X-10 | C1, the Editor peel, BE0 and G5 | More files read `legacy/` by path than X-1 and X-2 name. `e2e/editor-hover-card.cjs` and `e2e/editor-menu.cjs` read the tool list out of `legacy/03-editor.js`. Four scripts in `prototypes/spike3d/test/` read `legacy/01-model.js`. The load-order audit reads all nine sections, and G5 builds a test on it. `scripts/fp-ab.cjs` builds the old editor from `legacy/` at a ref. | The helper of X-1 serves them all. Each pull request that moves a section lists that section's readers among its files: C1 for `01-model.js`, the Editor peel for `03-editor.js`. G5 teaches the audit three layouts, with a test for each: joined, partly peeled and fully modular. The reference check at a go searches again for paths under `legacy/` in files outside it. |

### Additions to the outlines

Sections 4c, 5.3 and 5b add work that the stage text below does not know about. Each row names the outline and the slot it belongs to. The promotion carries these rows to the outlines through the amendments file.

| Id | Outline and slot | What is added | From |
|---|---|---|---|
| R1.0 itself | R1.0 | Merge or close pull request #150 before G0. The reference checker of R1.0 also reads the amendments file. It reports every row for stages R1.0 to R1.2 that it cannot match to a pull request in an outline, and the orchestrator stops if it reports one. | CI-3, Astra's review |
| Tracking | The promotion, then R1.0 | The promotion edits the draft of the tracking issue: the title drops "and accounts", the introduction says two runs, and the Run 2 section is removed. It also removes Run 2 and OD-17 (email code or link) from the state template. Stage R1.0 creates no Run 2 sub-issue. It adds backlog rows 39 and 46 of [backlog-rows.md](2026-12-13-modernization-run/backlog-rows.md) with a link to [the accounts plan](2026-12-18-accounts.md) and the words "proposed, waits for the owner's decisions". Before it creates the issue, the orchestrator reads the body it is about to post and confirms that no line names Run 2. | The split |
| State file | R1.0 | The live state file records the owner's approval, quoted, and the stop it reaches, before the run creates any label or issue. Its spending rows record three more values: Opus agents launched, advisor calls by agents, and the dollars for Opus agents and their advisor calls. A value the orchestrator cannot measure is written as "unknown", never as zero. | Astra's review |
| G0 | R1.1, before G1 | A new pull request: split the Chromium and WebKit browser jobs into shards. `e2e/run-suite.cjs` takes a shard number and a shard count, and a test proves that the shards together run every script exactly once. With no shard argument it runs everything and compares, as `npm run e2e` does today. Each shard uploads its screenshots under its own name, whether it passed or failed. One last job runs even when a shard failed: it gathers the screenshots, runs the one comparison for Chromium and uploads `e2e-screenshots`. | CI-1 |
| Dependabot pause | R1.1, in G0 | G0 also adds `open-pull-requests-limit: 0` for npm in `.github/dependabot.yml`. The file sets no limit today. The pause therefore starts before G8, the first pull request that edits `package.json`. | CI-3 |
| G2, amended | R1.1 | One more browser test. It seeds `localStorage` with the values the released 0.6.0 editor writes, under `gridwalk.autosave.v1` and the preference keys. Then it starts the build under test cold, on the same origin. The restored map and the preferences must match before the build writes anything. Stage R1.7 (platform layer) runs it on every pull request that touches storage. | Astra's review |
| G4, amended | R1.1 | `fp-ab` runs in its own CI job, with full history. | CI-2 |
| G8 | R1.1, after G6 | A new pull request: TypeScript 7.0.2 to 7.1 or later, and nothing else. `npm run typecheck` must pass with no source change. If it does not, the pull request is dropped and dependency-cruiser waits. | Section 5b |
| G9 | R1.1, after G8 | A new pull request: a coverage report with no threshold, and property tests. The properties are these. `migrate()` loads every version 1 fixture and changes nothing on a second pass. `canonical()` gives the same text whatever the key order, and after a save and a load. Any series of edits followed by as many undos gives the starting map, and the same number of redos gives the end map. Each property prints the seed of a failure, and each has one planted defect that it must catch. | Section 5b |
| S-B11 | R1.2 (spike), a new criterion | Biome, oxlint and the type checker with `checkJs` are each run as the M2 check, with an explicit list of globals and no browser environment. Each is run on three kinds of case: a clean control that must pass, the missing import of `History`, and one use of each browser global that platform rule 11 forbids. The spike records which tool catches every case, and that one is used. Where no tool catches a case, F1 keeps a hand-written check for that case. | Section 5b |
| S-B12 | R1.2, a new criterion | dependency-cruiser reads the import graph of the trial build. It is run on four cases: a clean control, a planted forbidden import, a planted new cycle, and a `.js` file that imports a `.ts` file without the extension. If it misses one, F1 writes `check-deps.mjs` by hand for that case. | Section 5b |
| The spike's brief and judge | R1.2 | The trial brief, its return shape, the judge and the gates name S-B11 and S-B12 beside S-B1 to S-B10. The verdict records the chosen tool, or the hand-written fallback, for each of the two checks. F1 reads that record and may not start without it. | Astra's review |
| A "no" at the stop | The go or no-go stop | One pull request removes the Dependabot limit line that G0 added. | CI-3 |
| F1, amended | R1.3 | `check:deps` and `check:imports` keep their names, so proofs P7 and M2 keep their commands. Behind them run the tools that passed S-B11 and S-B12. Each still has a test that plants a defect. knip is added as a report that fails nothing. | Section 5b |
| S2 and the raycaster conversion, amended | R1.5 and R1.6 | `render()` and its helpers stay in one module. That module imports nothing from the Editor, UI or IO sections and touches no `document` or `window`. | Section 5b, bin 3 |
| The end of the Dependabot pause | R1.6, after T11 (types complete) has merged | One pull request removes the Dependabot limit line. K2 no longer does this, because K2 may start long before T11. | CI-3 |
| K2, amended | R1.10 | `build-and-test` also runs `npm run build:site` without the deploy. knip becomes a check. Finding V-7 below says what must be settled first. Row GO-16 splits K2 into K2a and K2b. | CI-5 |

**Smaller corrections**

- Every count in the starting table replaces its old value in the plan, [proofs.md](2026-12-13-modernization-run/proofs.md), [state.md](2026-12-13-modernization-run/state.md) and the outlines.
- Proof P1 compares four files against the start commit, not one: `tests/fingerprints/generators.json`, `tests/fingerprints/settings-new.json`, `tests/sweep/known-failures.txt` and `tests/content/base.json`. The in-page fingerprint script of F2 computes all 158 pinned maps.
- `e2e/run-suite.cjs` is named in F2, F3 and C1. Its first step runs the old build, and no pull request listed it.
- `.github/pull_request_template.md` and the add-content skill name `sync-core`. C1 fixes both, under the rule that a pull request which removes a command fixes the documents that name it.
- The backlog row numbers in [backlog-rows.md](2026-12-13-modernization-run/backlog-rows.md) are stale. `docs/BACKLOG.md` has 33 rows today, so the rows are found by issue number.
- The Bird's-eye page keeps `gridwalk.*` keys in `localStorage`, receives seven messages from the editor and has eight test hooks on `window.Spike`. Stage R1.7's rule against `localStorage` outside `src/platform/` must either exempt `src/birdseye/` or route it through the platform layer. L0 decides, and writes the decision down.
- Any search across the repository excludes `.claude/worktrees/`. A leftover worktree there doubles every hit.
- Where an outline still applies the 25 percent share of Opus spending, the three measures of section 4c apply in its place. The outline of stage R1.6 is one such place.
- Where the stage text or an outline says "three runs", or puts Run 2 between Run 1 and Run 3, read two runs. Accounts are [a separate plan](2026-12-18-accounts.md).

### Corrections found at the start line, 2026-12-18

The reference check of stage R1.0 found these. The outlines of R1.1 and R1.2 carry the details. Where this table and an older row differ, this table wins.

| Id | Where | What was wrong | The correction |
|---|---|---|---|
| SL-1 | X-6 (G3 and outcome 12) | It says two scripts route a made-up test host. Three do: `editor-birdseye-photo.cjs:12` and `editor-creatures.cjs:245` use `five.test`, and `editor-prebuilts-firstperson.cjs:219` uses `https://ffs.test/editor/`. Two more scripts start their own server: `editor-menu.cjs:28` and `editor-door-types.cjs:148`. | G3 points the routes of all three hosts, and the two servers, at the one local server it adds. |
| SL-2 | X-8 and X-9 (the four `file:` exceptions) | They treat each exception as a whole check or script. `editor-prebuilts-firstperson.cjs` builds its pages p1 to p8 and its autosave scenario from the file at lines 55, 66, 251 and 258, not only the checks at lines 90 and 91. | The exception applies to the page loads that the four checks use: `editor-fp-modes.cjs:132-133`, `editor-prebuilts-firstperson.cjs:90` and `:91`, and `editor-fp-detail.cjs:207-214`. Every other page load in those scripts goes over HTTP. In `editor-prebuilts-firstperson.cjs` that means page p1 (opened at line 66, used by the checks at lines 90 and 91, and the source of `q1-share-dialog.png` at line 93) stays `file:`, and pages p2 to p8 and the autosave scenario move to HTTP. |
| SL-3 | G3 (the server) | The outline has the server serve the built editor at `/` and nothing else. `editor-birdseye-photo.cjs` needs `/prototypes/spike3d/` and repository files, and `editor-menu.cjs` needs `/gridwalk.html` and the 3D page. The overrides `FP_MOTION_HTML`, `REPAINT_SEAM_HTML` and `FPD_BUILD` name other built files. | The server serves the built editor at `/` and every repository file at its own path. The refusal of `file:` addresses wraps `page.goto` for every page of every context in `e2e/browser.cjs`. Today only WebKit is patched there, and `editor-birdseye-photo.cjs` uses `browser.newPage()`. Over HTTP the editor hands Bird's-eye to the 3D page, which it never did from `file:`, so a script may now load that page. |
| SL-4 | G3 (reference images) | The outline says to update the Share dialog checks and to expect one changed reference image, `q1-share-dialog.png`. X-8 says to leave those checks as they are, and that image is shot from a `file:` page at `editor-prebuilts-firstperson.cjs:93`. | G3 changes no reference image. If any reference image differs in G3, the stage stops and reports. |
| SL-5 | R1.1 outline (counts) | It names 13 editor scripts, seven pull requests and 16 screenshots. | There are 23 editor scripts today and 24 with G2's. R1.1 has ten pull requests, and nine of them must not change the built file. The reference screenshots number 18. |
| SL-6 | V-2 (the Bird's-eye path constant) | It puts the constant at `legacy/07-ui.js:1640`. | The constant is now at `legacy/07-ui.js:1646`, since pull request #202 moved it. |
| SL-7 | The Dependabot pause row | It calls G8 the first pull request that edits `package.json`. G6 (it removes `e2e:app`) and G5 (it adds `rolldown`) edit it first. | The pause starts in G0, which merges before both, so the order is harmless. The order of `package.json` changes is G6, G5, G8, G9. |
| SL-8 | G0 (artifacts and the gather job) | The row has each shard upload its screenshots under its own name. A rerun with `gh run rerun --failed` uploads a name that already exists in the run, and `upload-artifact` v4 and later refuse that without `overwrite: true`. The gather job must also put every Chromium shard's `e2e/out` into one folder, because `scripts/fetch-screenshots.mjs` needs the workflow name "Browser tests", the artifact `e2e-screenshots` and its `diff/` folder. | Each shard uploads with `overwrite: true`, whether it passed or failed. One gather job runs even when a shard failed, runs the one comparison and uploads `e2e-screenshots` with its `diff/` folder. |
| SL-9 | S-B1 and S-B4 (screenshots) | They compare 16 screenshots. There are 18, and they match only on Linux CI. | The spike compares 18 screenshots on Linux CI, in the temporary workflow on its own branch (row SL-11). On Windows it compares build against build, with software drawing. |
| SL-10 | G9 (the one dependency) | The brief template says to add no dependency, and a coverage report needs a provider that is not installed. | G9 may add `@vitest/coverage-v8` at the version that matches vitest 5.1.2, under the MIT licence, recorded from its own licence file. `fast-check` is already a dev dependency. |
| SL-11 | R1.2 (spike), the branch | The plan and the outline put both halves of the spike on one branch, `spike/modernization`. The outline now runs three trials at once, each in its own worktree. Git cannot check out one branch in two worktrees, and all three trials edit `package.json`. | Each trial works on its own branch and pushes only to it: `spike/modernization-build-a`, `spike/modernization-build-b` and `spike/modernization-shell`. The temporary workflow runs on a push to any branch under `spike/`, on standard runners only. The three branches are kept, unmerged, until Run 3 starts. |

### Corrections found at the go, 2026-12-19

The reference check at the owner's go (2026-12-19, workflow run `wf_252859e6-63b`) tested the outlines of R1.3 to R1.11 against `main` at `efaa072`. The outlines carry the details. Where this table and an older row differ, this table wins. Row GO-19 records where the fixes of findings V-1 to V-8 were written, so those eight findings are closed before their stages start.

| Id | Where | What was wrong | The correction |
|---|---|---|---|
| GO-1 | R1.3, F2 (CI layout) | F2 had one "Chromium job" run the suite against both builds. No job has that name, and one job would pass the 20-minute step limit of X-5 (the CI limits). | The Vite target runs in its own Chromium shard jobs in `e2e.yml`, beside the old build's shards. The gather job compares each of the 18 screenshot pairs, old build against Vite build, with no tolerance, as well as each against its reference. `fp-ab` keeps its own job (CI-2, the `fp-ab` job). |
| GO-2 | R1.3, F2 rule 1 (`index.html`) | F2 said `index.html` is a copy of `legacy/head.html` with one script tag changed. But `head.html` ends with `<script>`, `(() => {` and `"use strict";`, and `foot.html` holds `</script>`, `</body>` and `</html>`. | `index.html` is everything in `head.html` above its last three lines, then one module script tag, then `</body>` and `</html>`. The test compares everything above those three lines, byte for byte. |
| GO-3 | R1.3, F2 rule 3 (the fingerprints) | F2 said 104 fingerprints, against the P1 row. 158 maps are pinned: 104 in `generators.json` and 54 in `settings-new.json`. | `e2e/editor-fingerprints.cjs` computes all 158 pinned maps inside the built page and compares them with both files. |
| GO-4 | R1.3, F2 rule 4 (High detail) | F2 said to run `fp-ab` with High detail. `scripts/fp-ab.cjs` pins Normal detail only. | F2 adds a `--detail high` option to it and records one High run against the Vite build. Normal stays the gate (P2, first person frame by frame). |
| GO-5 | R1.3, F2 (four items with no home) | X-7 (software drawing), X-9 (texture parity), the target option of `e2e/run-suite.cjs` and SL-3 (the local server) were in no part of F2. | F2 carries them as rules 5 to 8. Locally, the build-against-build screenshots run with `FFS_E2E_SOFTWARE=1`. A texture-parity hook replaces the text patch, and a planted texture change must fail. `run-suite.cjs` takes the target. `e2e/serve.cjs` still serves every repository file. |
| GO-6 | R1.3, F1 (new dependencies) | F1 uses oxlint, dependency-cruiser and knip, but no outline allowed them as dependencies. The spike ran its cases on four sections, not on real modules. | F1 may add oxlint 1.98.0 (MIT), dependency-cruiser 18.9.1 (MIT) and knip, each with its licence read from its own file. knip is a report that fails nothing. F1 shows a clean oxlint run and the planted `History` failure on the spike branches' modules, in scratch worktrees. A test asserts that the globals list names no section-owned name. |
| GO-7 | R1.3, F3 (the one-file build ends) | The owner answered OD-12 (one-file copy) "without" on 2026-12-19. F3 still kept the one-file build in use and left `AGENTS.md` alone, against X-8, X-9 and V-1 (`AGENTS.md` against the code). | From F3 nothing uses the one-file build. F3 retires the four `file:` checks, empties `FILE_EXCEPTIONS`, makes `e2e/editor-file-guard.cjs` refuse every `file:` address, and builds with Vite in the first step of `e2e/run-suite.cjs`. F3 also fixes the three `AGENTS.md` lines it makes false. `build-legacy` stays in `npm run check` until C1 deletes it. |
| GO-8 | R1.3, F4 (removals) | F4 left the dev dependency `@vitejs/plugin-react` installed, and only the React app needs it. | F4 removes it, and its import in `vite.config.ts` if F2 left one. `three` and `@types/three` stay, because Bird's-eye needs them. |
| GO-9 | R1.4, C0 and C1 | The C0 row forbade the helper that X-1 needs. C1 never edited `STILL_JOINED`, `gen-ab` (X-3), the readers of X-10 or the documents that name the removed commands. Its gate counted 2,200 generated lines. | C0 adds the helper. C1 gains steps 1a, 4a and 6a, and a wider step 7. The gate reads about 3,070 generated lines. |
| GO-10 | R1.5 S2, R1.6 T7 and R1.9 X7 (`render()`) | The amended rule keeps `render()` in its own module with no Editor, UI or IO import. S2 gives the whole raycaster module those imports, no outline splits `render()` out, and S2 cites line 375 for a load-time read that is at line 738 (corrected from 736 on 2026-12-20). | S2 cites line 738 and still moves the section whole. Until the split, no pull request adds an Editor, UI, IO, `document` or `window` use inside `render()` or its helpers. R1.9 gains a required split, X7, with a lint rule. |
| GO-11 | R1.5, S1 to S5 (readers) | X-2 and X-10 name readers of the moved files that no peel listed. | S1 lists `tests/viewer-parchment.test.ts` through the C0 helper. S5 lists `e2e/editor-hover-card.cjs` and `e2e/editor-menu.cjs`. Every peel lists the add-content skill. |
| GO-12 | R1.6 (spend, Dependabot, `gen-ab`) | The checkpoint recorded the frontier share, which section 4c replaced. No step ended the Dependabot pause or pointed `gen-ab` at the TypeScript entry. | The checkpoint records the three measures of section 4c. One pull request after T11 removes `open-pull-requests-limit: 0`. T11 points `scripts/gen-ab.mjs` at the TypeScript entry (X-3). |
| GO-13 | R1.7, L0 and L4 | L4 put rule 11 in `check-deps.mjs`, but the spike found oxlint enforces it. L0's `tests/platform-contract.ts` is never run, and L0 says the interface serves a run that no longer exists. | L4 adds oxlint's restricted-globals and restricted-properties rules to `npm run check:deps`. L0 names `tests/platform-contract.test.ts` and `e2e/editor-platform-contract.cjs`, and decides about `src/birdseye/`. The interface serves the accounts plan only through optional types. |
| GO-14 | R1.8, the scout and BE0 to BE4 | The outline missed files that name `prototypes/spike3d/`, the `package.json` edits of BE0 and BE4, the `vendor/` folder, the owner of the `legacy/` readers (X-10) and the water, lava and ink shots. | The scout lists the files. BE0, BE1, BE2 and BE4 are corrected as the outline says. The path constant waits for X8, a required pull request in R1.9. |
| GO-15 | R1.9 (ids) | The pull request ids X1 to X6 look like the amendment rows X-1 to X-10. | One sentence at the top of R1.9 tells them apart. The ids stay. |
| GO-16 | R1.10, K2 and K3 | K2 and K3 each named two starting points. K3 put `fp-ab` back in the Chromium job, against CI-2. K2 repeated checks that F3 already added. | K2 splits into K2a and K2b, with one starting condition each. K3 keeps one build target and a browser cache. The Bird's-eye tests join CI in BE4. |
| GO-17 | R1.11 (lists and evidence) | The writers' lists omitted `docs/ARCHITECTURE.md` and `prototypes/README.md`. Step 2 had no `fp-ab --ref` run, and the release notes did not say the one-file copy is gone. | Both lists are corrected, the allowed history records are named, step 2 runs `node scripts/fp-ab.cjs --ref <start-sha>`, and the release notes say where the DM opens the editor instead. |
| GO-18 | The plan body | The plan body still carries numbers that the starting table and the later rows corrected. The body stays as the owner approved it, so read it with these corrections. Line numbers are those of this file with this table in place. | Read 18 screenshots for 16 (lines 75, 703, 718, 833, 887, 1731). Read the jobs `e2e (chromium 1/2)`, `e2e (chromium 2/2)` and `e2e (chromium screenshots)` for `e2e (chromium)` (line 703). Read 158 pinned maps for 104 fingerprints (lines 703, 895, 926). Line 1412 predates the sharded jobs, the gather job, the `fp-ab` job and the removal of `npm run e2e:app`. Read TypeScript 7.1.2 for 7.0.2 (lines 137, 282, 834). Read 25 browser scripts for 23 (line 1539). The dated measurements and line 1281 stay as history. Read about 3,070 generated lines for 2,231 or 2,200 (lines 746, 931, 411). |
| GO-19 | Findings V-1 to V-8 | The rule of "Findings assigned to later stages" says no stage starts while a row names it and is open. | At the go, the orchestrator wrote every fix into its outline at once, in this pull request, so no later stage waits on one. V-1 is in F3 and C1 (`AGENTS.md`). V-2 (the Bird's-eye path constant) uses its first option: the path stays until the UI section is typed, BE1 keeps a redirect, and R1.9's X8 changes it. V-3 is in L4's proofs. V-4 is in R1.8's scout, BE0 and BE2. V-5 is in R1.9. V-6 is in F2 and F3's gate. V-7 is the split of K2 and K3, with the Bird's-eye tests in BE4. V-8 is in R1.11's step 2. The state file records each as closed. V-11 and V-12 stay open, because Run 3 is not approved. |

### Findings assigned to later stages

GPT Astra reviewed this plan on 2026-12-18. Its findings for stages R1.0 to R1.2 are in the tables above. The findings below concern later stages, and each is assigned to the stage that must close it. A Sonnet agent opened the cited lines behind most of them, and every fact it opened held. It did not open the outlines behind V-11 and V-12, and V-10 was not on its list, so those three rest on Astra's reading alone. Rows V-3, V-6, V-9 and V-10 back up a fix that is already in the tables above. The go check of 2026-12-19 wrote the fixes of V-1 to V-8 into the outlines (row GO-19 above), so those eight are closed. The fixes for V-11 and V-12 are not designed yet.

**The rule.** No stage starts while a row below names it and is open. The stage's first pull request is documents-only. It writes the fix for each such row into the stage's outline and marks the row closed in the state file. If the fix needs a decision, the orchestrator stops and asks the owner.

| Id | Closes before | The finding | What closing it means |
|---|---|---|---|
| V-1 | F3 and C1, in R1.3 and R1.4 | `AGENTS.md` forbids a build step for the editor and requires the generated core. The run makes both rules false at particular merges, and the full rewrite of `AGENTS.md` waits for R1.11. In between, every agent reads rules that contradict the code. | Each pull request that makes a line of `AGENTS.md` false changes that line in the same pull request. F3 and C1 list `AGENTS.md` among their files. |
| V-2 | R1.5 (peel sections) and BE1 | The path to the Bird's-eye page is a constant inside the UI section, at `legacy/07-ui.js:1640`. BE1 changes it. The proof for moving the UI section compares the section with the frozen commit, and its list of allowed differences names only the IO start-up line. | The path stays as it is until the UI section has been moved and typed. Or the UI move's outline names the path as an allowed difference, with its own test that the Bird's-eye page still opens. |
| V-3 | R1.7 (platform layer) | A storage change could require a marker that old autosaves do not have. It would pass a test that writes and reads with the new build, and still hide the DM's autosave. | The test that G2 adds runs on every pull request of the stage. |
| V-4 | R1.8 (Bird's-eye) | BE0's fixed shots cover orbit, Walk, shadows and particles. They do not cover water, lava or the ink outline. BE2 still says "the seven items", and the page now patches shaders for water and lava. A shader patch that silently stops applying would pass. | BE0 lists every place that sets colour encoding and every render pass. BE2 asserts that each shader replacement took effect. The fixed shots and the taste page include water, lava and ink. |
| V-5 | R1.9 (splits) | The moved-lines proof is added in the catalog split only, and another split may run first. The proof checks that lines moved and how many. It does not check their order. | The first split that runs adds the proof. The proof compares the order of the moved lines, and one planted case reorders two initialisations and must fail. |
| V-6 | F3 | The same finding as X-9: texture parity needs a test hook before the one-file build is retired. | X-9 is done and its planted texture change fails. |
| V-7 | R1.10 (CI guards) | K2 may start after R1.3, and it is amended to run `build:site`. That command still runs the old one-file build. K3 names two starting points in one item, and it puts `fp-ab` back in the Chromium job, against CI-2. | K2 and K3 are split into pull requests with one starting condition each. After each one, `build-and-test`, the site assembly and the frame job are all green. |
| V-8 | R1.11 (documents and release) | The release asks for frame parity with the frozen commit. `fp-ab` compares with `main` unless a ref is given. On the release checkout that can compare the editor with itself and print 60 identical frames. | The release evidence is a run of `fp-ab --ref <start-sha>`, with both commit ids printed. |
| V-9 | The go, when OD-12 (one-file copy) is answered "keep" | The "keep" option has no build, no proofs and no rule for when it ends. C1 deletes the inputs of the one-file build, and the release notes say the copy is gone. | Before a "keep" answer is accepted, the orchestrator writes an amendment that names the kept build, its proofs and its cost, and the owner approves it. |
| V-10 | The go, when OD-19 (go or no-go) is answered with a smaller cut | A smaller cut does not say which guards and which release conditions it keeps. | The go or no-go report gives, for each cut it offers, the list of pull requests, the guards kept, the release conditions and a spending limit. |
| V-11 | R3.0 (desktop start line) | Run 3 cannot yet run without accounts. The desktop adapter's outline requires the storage rule of the web library, which accounts would build. Stage R3.6 still requires the export bundle of the accounts plan and both sign-in paths, and its outline skips only the sign-in pull request. | R3.0 writes an export and import format for the save data that exists after Run 1. Library storage and sign-in become conditional in the outlines. The desktop run is checked against a web build that has neither. |
| V-12 | R3.0 | If the owner chooses Electron, the start line changes a folder name and the smoke test's driver. The later outlines still prescribe Tauri's documentation, Cargo, its signing and a Rust cache. On the Tauri path, the shell stage picks an empty adapter and still requires the editor to boot. | R3.0 writes the later outlines for the chosen shell, gives the shell stage an adapter that can boot the editor, and records whether pointer lock on the Mac decides the shell. |

## Starting state, as first measured on 2026-12-13

The section above supersedes the numbers in this one. The method and the load-order measurement still hold.


Measured on 2026-12-13 at commit `66fbcdc` (merge of PR #133, the repaint seam fix). The checkout moved from `d8eb383` to `66fbcdc` during this planning session, so another session writes to it. **Re-measure every row at the start line.**

| Fact | Value | How it was measured | Confidence |
|---|---|---|---|
| Editor source | 708,337 bytes and 8,271 lines in `legacy/` (nine `.js` sections and `head.html`) | `wc -lc legacy/*.js legacy/head.html` | High |
| Largest sections | `07-ui.js` 138,549 bytes; `04-render2d.js` 133,468; `05-raycaster.js` 112,551; `06-generators.js` 90,381; `01-model.js` 82,169 | The same command | High |
| Phase 2 code | 2,925 lines in `src/`, of which 2,231 are the generated core | `find src -type f \| xargs wc -l` | High |
| Bird's-eye page | `prototypes/spike3d/index.html`, 1,270 lines, three.js r128 from a CDN | Read by the three.js research agent at `d8eb383` | High; it grows before #103 closes |
| Unit tests | 12 files in `tests/` | `ls tests` | High |
| Browser tests | 13 editor scripts and `e2e/app-smoke.cjs`; all 13 contain a `file://` address, and `editor-menu.cjs` also starts its own HTTP server | `ls e2e/editor-*.cjs`, then a search for `file://` and `createServer` | High. The count was 12 at `d8eb383`; PR #133 added `editor-repaint-seam.cjs`. |
| Reference screenshots | 16 in `e2e/reference/`, compared on Linux only | Proofs agent | High |
| First-person check | `npm run fp-ab`, local only, not in CI; it injects its hook by text replacement | Read `scripts/fp-ab.cjs` | High |
| Load order | One load-time reference runs between application sections, outside the bootstrap at the end of `08-io.js`; the four core files reference nothing outside the core | My script, see below | High for what it measures |
| Versions | Node 22.23.5, Vite 8.4.1, TypeScript 7.0.2, vitest 5.1.2, Playwright 1.65.2, three ^0.187.0, Rolldown 1.3.4 | `package.json`, lockfile, research agents | High |
| App version | 0.5.1; the art and content run plans to release 0.6.0 | `package.json`, issue #103 | High |
| The owner's PC | Podman 5.8.3 with its WSL machine; Rust 1.96.0; no Docker; no Supabase CLI | Ran each `--version` | High |
| GitHub plan | The organization is on the Team plan; the repository is private | `gh api orgs/prisant-labs`, `gh api repos/...` | High |
| The live site | `projects.prisantlabs.com/ttrpg-five-foot-step/`. GitHub reports `https_enforced: false` for it, and the `http://` address answers 200 with no redirect. Five other prisant-labs repositories have Pages sites on the same host name. | `gh api repos/.../pages`, one request to the `http://` address, and `has_pages` for each repository in the organization | High for the settings. I did not open the other five sites. |
| Issue labels | The repository has twelve `area:` labels, among them `area: infra`, `area: editor` and `area: prototypes`. It also has `size: S`, `size: M`, `size: L`, `priority: now`, `priority: next`, `priority: later`, `needs owner`, `paused: D4` and `run: art-content-2026-12`. It has no label named `infra`, `modernization`, `accounts`, `desktop` or `tracking`. | `gh label list` | High |

### What this plan assumes the art and content run finished

The run starts after [#103 (art and content run)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/103) closes. #103 was open on 2026-12-13, with stages 1 to 4 done.

- Version 0.6.0 is released, or the owner says to start without it.
- No open pull request touches `legacy/` or `prototypes/spike3d/`.
- Whatever [#98 (Bird's-eye lighting)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/98), [#99 (ink-outline mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/99), [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100) and [#101 (photo mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/101) shipped is on `main` and runs on r128. On 2026-12-13 the page had contact shadows, particles and flame flicker. It had no moving water, ink-outline, lift, photo mode or post-processing. Stage R1.8 (Bird's-eye) re-inventories this.
- The editor is larger than 708,337 bytes. The steps in this plan do not depend on its size.
- Content work pauses while stages R1.3 to R1.6 run. A content pull request during that window forces a new frozen baseline, as section 4 explains. The pause is an ask of the owner: OD-18 (content pause). During the first slice and at the stop, content work goes on.

### The load-order measurement

The whole conversion rests on one fact: almost nothing in the editor runs at load time across section boundaries. I measured it and did not assume it.

- **Method.** A script parsed each section with `rolldown/parseAst`. It followed immediately-invoked functions, load-time callbacks and local functions called at load time. It listed every reference to a name owned by another section. It does not follow method calls on local objects, so the counts are upper bounds on what it can see.
- **Result at `66fbcdc`.** The four core files (`01-model`, `01b-library`, `02-history`, `06-generators`) reference no application section at any time. Outside the bootstrap, two load-time references cross sections:
  1. `03-editor.js` calls `History.onApply` at load.
  2. `05-raycaster.js:375` reads `Render2D.kit` at load.
- **The bootstrap.** The last lines of `08-io.js` build `window.Gridwalk` and call `start()`. One top-level statement names the other sections, and `start()` runs at load and reaches into them. That is the editor starting. It moves to `src/editor/main.ts`.
- **Which direction matters.** A load-time reference from an application section into the core cannot break the conversion. The core names no application section, so a module loader always evaluates the core first. Stage R1.4 also makes the core real modules before any application section is peeled. `History.onApply` is a reference of this kind. A load-time reference between two application sections can break the conversion, because those sections import each other in cycles. `Render2D.kit` is the only one.
- **Re-measured on 2026-12-14 at `827eb4e`.** One day of content work had added two load-time references. #143 (creature tokens, part 1) put a loop over `CATALOG` in `04-render2d.js` to fill `ICONS`, and another in `05-raycaster.js` to fill `SPRITES`. Both run from an application section into the core, so neither matters. The gate as first written counted them, and it would have stopped the run for a re-plan.
- **The gate.** `node tools/loadtime-audit.mjs <repo root> --gate` prints the facts that matter as four lines, with names and no line numbers. The core names no application section. `Render2D.kit` is the only load-time reference between application sections or inside the core. The bootstrap has the shape described above. The gate leaves out load-time references from an application section into the core. [loadtime-audit.golden.txt](2026-12-13-modernization-run/tools/loadtime-audit.golden.txt) holds the four lines as measured at `827eb4e`. Stage R1.0, the go and the test from G5 compare with that file. In this plan, "a new load-time reference" means any difference from it. The tool's full report lists every load-time reference, including those the gate leaves out and those the bootstrap makes.
- **Load-time side effects.** `05-raycaster.js:1173` adds a `visibilitychange` listener to `document`. `07-ui.js:1461` adds a `message` listener to `window`. Everything else happens inside `start()`.
- **Cycles at call time.** Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO. ES modules allow these, because no cycle is used at load time.

Stage R1.1 (groundwork) turns this measurement into a committed test, so every later stage checks it again.

```mermaid
flowchart TB
  Model["01-model"]
  Library["01b-library"]
  History["02-history"]
  Generators["06-generators"]
  Editor["03-editor (Bus, TOOLS, Editor)"]
  Render2D["04-render2d"]
  Raycaster["05-raycaster"]
  UI["07-ui"]
  IO["08-io"]
  Library --> Model
  History --> Model
  Generators --> Model
  Generators --> Library
  Raycaster ==>|"load time: Render2D.kit"| Render2D
  Editor ==>|"load time: History.onApply"| History
  Raycaster --> Editor
  UI --> Editor
  UI --> Render2D
  UI --> Raycaster
  IO --> Editor
  IO --> Render2D
  IO --> Raycaster
  IO --> UI
  Editor -.->|"call time"| Render2D
  Editor -.->|"call time"| Raycaster
  Editor -.->|"call time"| Generators
  Editor -.->|"call time"| UI
  Raycaster -.->|"call time"| IO
  UI -.->|"call time"| IO
```

Every application section also uses the core. Those arrows are left out to keep the picture readable.

## 1. Before and after

### 1.1 What changes for the DM

| When | What the DM notices |
|---|---|
| During Run 1 | Nothing in the editor. The same site address, the same saved maps, the same autosave, the same preferences and the same share links. |
| End of Run 1 | Bird's-eye opens without an internet connection. Its colours and lights are re-tuned, and the owner approves the look at the taste stop. |
| End of Run 1 | The one-file copy of the editor is no longer built. The editor is opened from the website. An old saved copy of the file keeps working but gets no updates. |
| End of Run 1 | The `/next/` preview page and the old Bird's-eye address redirect to the new pages. |
| Run 2, once the owner turns the switches on | A "My maps" list, sign-in, cloud save, a share link for any saved map, and favorites that sort first. Until then nothing changes. |
| Run 3 | An installable app for Windows and Mac. It works offline and uses the system's own Open and Save windows. |

### 1.2 Repository layout

**Today**

```
legacy/            nine .js sections + head.html, joined by cat into one HTML file
src/               the phase 2 React app, plus the generated core and its types
prototypes/        Style Lab, and the Bird's-eye page (spike3d) on three.js r128
scripts/           build-legacy.sh, sync-core.mjs, build-site.mjs, fp-ab.cjs, ...
tests/  e2e/       vitest; Playwright scripts that open file:// addresses
```

**After Run 1, with the folders Runs 2 and 3 add**

```
index.html         the editor page (was legacy/head.html)
birdseye/index.html the Bird's-eye page
src/core/          model, library, history, generators, nav (TypeScript)
src/editor/        editor, render2d, raycaster, ui, io, main (TypeScript)
src/birdseye/      the Bird's-eye modules (TypeScript, three.js from npm)
src/platform/      one interface; web adapter now, desktop adapter in Run 3
src/cloud/         Run 2: sign-in, library, sync, share links, favorites
supabase/          Run 2: config, migrations, database tests
src-tauri/         Run 3: the desktop shell (the folder name depends on OD-2, the shell choice)
public/birdseye/maps/   the eight Bird's-eye sample maps
tests/  e2e/  scripts/
```

**Verdict for every `legacy/` file**

| File | Bytes at `66fbcdc` | Verdict | Becomes | Stage |
|---|---|---|---|---|
| `legacy/head.html` | 55,686 | Convert | Root `index.html`. The markup and the inline styles stay byte for byte. | R1.3 (the flip) |
| `legacy/01-model.js` | 82,169 | Convert | `src/core/model.ts` | R1.4 (core first), R1.6 (TypeScript) |
| `legacy/01b-library.js` | 17,659 | Convert | `src/core/library.ts` | R1.4, R1.6 |
| `legacy/02-history.js` | 4,441 | Convert | `src/core/history.ts` | R1.4, R1.6 |
| `legacy/06-generators.js` | 90,381 | Convert | `src/core/generators.ts` | R1.4, R1.6 |
| `legacy/04-render2d.js` | 133,468 | Convert | `src/editor/render2d.ts` | R1.5 (peel sections), R1.6 |
| `legacy/05-raycaster.js` | 112,551 | Convert | `src/editor/raycaster.ts` | R1.5, R1.6 |
| `legacy/07-ui.js` | 138,549 | Convert | `src/editor/ui.ts` | R1.5, R1.6 |
| `legacy/08-io.js` | 19,873 | Convert | `src/editor/io.ts`. Its last lines, the `window.Gridwalk` hook and the `start()` call, move to `src/editor/main.ts`. | R1.5, R1.6 |
| `legacy/03-editor.js` | 53,560 | Convert, last | `src/editor/editor.ts`, holding `Bus`, `TOOLS` and `Editor` | R1.5, R1.6 |

**Verdict for every file under `src/` and the files beside it**

| File | Lines | Verdict | Reason |
|---|---|---|---|
| `src/core/gridwalk-core.js` | 2,231 | Retire, in two steps | It is generated. In R1.4 (core first) its content becomes four hand-written lines that re-export the four real modules, so every importer keeps working. T11 in R1.6 deletes it. |
| `src/core/gridwalk-core.d.ts` | 133 | Convert | It keeps typing the core for the tests until T11. Its types move into the `.ts` modules in R1.6 (TypeScript). The file is then deleted. |
| `src/core/index.ts` | 2 | Keep | It re-exports the core and `nav` for the tests. It stays the one door to the core. T11 points it at the four modules. |
| `src/core/nav.ts` | 48 | Keep | `buildNav` and `canStand` serve the map sweep, the small-maps test and the core test. Its import of `./gridwalk-core.js` changes in T11. |
| `src/main.tsx` | 10 | Retire | React entry point. The seven React files go together in F4, the last pull request of R1.3. Until then they sit unused and still pass the type check. |
| `src/App.tsx` | 64 | Retire | React shell. |
| `src/app.css` | 25 | Retire | Styles for the React shell. |
| `src/store.ts` | 91 | Retire | A zustand store. The editor's own history is the one op path. |
| `src/render2d/PixiMapView.tsx` | 99 | Retire | PixiJS view. The Canvas 2D renderer in `04-render2d.js` is the product. |
| `src/render3d/Scene3D.tsx` | 154 | Retire | React Three Fiber view. Bird's-eye is the 3D product. |
| `src/render3d/buildLevel.ts` | 68 | Retire | A box builder used only by the React Three Fiber view and one block in `tests/core.test.ts`. That test block goes with it. |
| Root `index.html` | - | Replaced | F2 in R1.3 overwrites the React entry page with the editor's page. |
| `vite.config.ts`, `tsconfig.json` | - | Convert | The React plugin goes. Two pages are built. Stricter options arrive in R1.6. |
| `prototypes/spike3d/index.html` | 1,270 | Convert | It becomes `src/birdseye/*.ts` and `birdseye/index.html`. The old path keeps a redirect page. |
| `prototypes/spike3d/test/*.cjs` | 7 files | Convert | The checks worth keeping become `e2e/birdseye-*.cjs` and run in CI. |
| `prototypes/spike3d/package.json`, `package-lock.json` | - | Retire | They install three 0.128.0, which `test/run.cjs` serves in place of the CDN. BE4 deletes them once the page uses the root package. |
| `prototypes/spike3d/maps/` | 8 files, 1.5 MB | Keep, moved | They ship at `birdseye/maps/` from `public/birdseye/maps/`. |
| `public/maps/` | 15 files, 1.6 MB | Keep, moved | Only `tests/core.test.ts` reads them. They move to `tests/fixtures/maps/`, so the build does not ship them. |
| `prototypes/style-lab/` | - | Keep | Reference only. The site still copies it. |
| `scripts/build-legacy.sh`, `scripts/sync-core.mjs` | - | Retire | R1.4 (core first). |
| `scripts/fp-ab.cjs` | - | Convert | It becomes independent of how the editor is built, in G4 (R1.1) and F3 (R1.3). |
| `scripts/build-site.mjs` | - | Convert | It assembles the new layout and the redirect pages. |
| `scripts/backlog-page.mjs`, `scripts/create-issues.sh`, `scripts/fetch-screenshots.mjs` | - | Keep | Paths that name `legacy/` are updated. |
| `e2e/app-smoke.cjs` | - | Retire | It tests the React app. Its CI step goes in G6. The file goes in F4. |
| `e2e/editor-*.cjs` (13), `e2e/browser.cjs`, `e2e/run-suite.cjs`, `e2e/compare-screenshots.mjs` | - | Keep | They open the editor over HTTP from R1.1. |
| `tests/*.test.ts` (12) | - | Keep | They import the core through `src/core`. One file names the generated file directly, and C0 fixes it. |

### 1.3 Build pipeline

```mermaid
flowchart LR
  L["legacy/head.html and nine .js sections"] -->|"cat (scripts/build-legacy.sh)"| G["dist-legacy/gridwalk.html (one file)"]
  L4["four core sections"] -->|"scripts/sync-core.mjs"| C["src/core/gridwalk-core.js (generated)"]
  C --> V["Vite and React app in src/"]
  V --> D["dist/ (phase 2 app)"]
  C --> T["vitest (12 files)"]
  S["prototypes/spike3d/index.html"] -->|"copied as is; three.js r128 from a CDN"| SITE["_site/ (GitHub Pages, by hand)"]
  G --> SITE
  D --> SITE
```

```mermaid
flowchart LR
  SRC["src/core, src/editor, src/birdseye, src/platform, src/cloud (TypeScript modules)"] -->|"tsc --noEmit"| TC["type check"]
  SRC -->|"vitest"| UT["unit tests"]
  SRC -->|"vite build"| DIST["dist/: index.html, birdseye/index.html, hashed assets"]
  DIST -->|"scripts/build-site.mjs"| SITE["_site/ (GitHub Pages, by hand)"]
  DIST -->|"desktop shell bundles dist/ (Run 3)"| APP["Windows and Mac installers"]
  SUPA["supabase/ migrations and tests (Run 2)"] -->|"deploy workflow, by hand"| DB["Supabase project"]
```

| Step | Today | After |
|---|---|---|
| Join the editor | `cat` joins ten files into one HTML file inside one function scope. | Vite bundles ES modules. Each file names what it imports. |
| Share the core | A script copies four sections into a generated file. CI fails if the copy is stale. | The editor and the tests import the same four modules. There is no copy. |
| Check types | Only the phase 2 app and the tests are checked. The editor is not. | `tsc --noEmit` checks every file. |
| Size guard | The one file must stay under 1,500,000 bytes. | Each entry (editor, Bird's-eye, cloud) has a byte budget in `size-budget.json`. |
| three.js | A script tag loads r128 from cdnjs. | Vite bundles the npm package. No request leaves the site. |
| Develop | Edit, run `npm run build-legacy`, reload. | `npm run dev` reloads the editor on save. |

### 1.4 Runtime

Today the page is one script in one scope, with every browser feature used directly where it is needed. After the run, the editor talks to the browser or the desktop through one interface.

```mermaid
flowchart TB
  subgraph page["Editor page: a browser tab or the desktop window"]
    UI["editor: UI, tools, 2D map, first person"] --> CORE["core: model, history, generators, library"]
    UI --> PL["platform layer: one interface"]
    UI -.->|"loaded only when the accounts switch is on"| CLOUD["cloud: sign-in, sync, share links, favorites"]
    CLOUD --> PL
    CLOUD --> CORE
  end
  PL -->|"web adapter"| WEB["localStorage, IndexedDB, download links, clipboard, window.open"]
  PL -->|"desktop adapter (Run 3)"| DESK["app-data files, native dialogs, system browser, deep links"]
  UI -->|"map handoff and messages"| BE["Bird's-eye page: three.js from npm, works offline"]
  CLOUD -->|"HTTPS"| SB["Supabase: Auth and Postgres with row-level security"]
```

| Part | Today | After |
|---|---|---|
| Editor code | One function scope; nine objects such as `Editor` and `UI`. | Modules with imports. The same nine objects, with the same names. |
| Test hooks | `window.Gridwalk`, built at the end of `08-io.js`. | `window.Gridwalk`, built in `src/editor/main.ts`. The name stays. |
| Storage | `localStorage` keys starting `gridwalk.`, read and written in several files. | The same keys, through the platform layer. |
| Bird's-eye | A separate page opened with `window.open`; the map crosses in `gridwalk.handoff3d`. | The same design. The platform layer opens the window. |
| Outside requests | One: the three.js CDN, from the Bird's-eye page. | None with the switches off. Supabase only with the accounts switch on. |

### 1.5 Data flow

The left half exists today and does not change. The right half arrives in Run 2, behind the switches.

```mermaid
flowchart LR
  E["An edit in the editor"] --> OP["op: before and after"]
  OP --> H["History: undo and redo"]
  H --> MAP["map in memory (schema v2)"]
  MAP --> R2["2D map"]
  MAP --> FP["first person"]
  MAP -->|"always, as today"| AS["autosave slot gridwalk.autosave.v1"]
  MAP -->|"library switch on"| LIB["local library: one record per map"]
  LIB -->|"signed in and online"| SYNC["save_map(id, base_rev, doc)"]
  SYNC -->|"base_rev matches"| OK["server keeps it, rev + 1"]
  SYNC -->|"base_rev is stale"| CC["keep both: server version plus a conflict copy"]
```

### 1.6 CI

Section 5 has the full tables. In short:

| | Today | After |
|---|---|---|
| Workflows | `ci.yml`, `e2e.yml`, `pages.yml` | Those three, plus `security.yml` in Run 1, `backend.yml` and `supabase-deploy.yml` in Run 2, `desktop.yml` and `release-desktop.yml` in Run 3 |
| Editor in the browser tests | Opened from a `file://` address | Served over HTTP by a small local server |
| `fp-ab` | Local only | Also in the Chromium job |
| Bird's-eye | Not tested in CI | Reference screenshots and a draw-call limit in the Chromium job |
| Guards | The generated-core drift check and the one-file size budget | Bundle-size budgets, dependency rules, a build-determinism check, a secret scan, a dependency audit |

### 1.7 What changes for a developer or an agent

| Topic | Today | After |
|---|---|---|
| Where to edit | `legacy/` for the editor; `src/` is a paused second app. | `src/` only. There is one app. |
| After editing a core file | Run `npm run sync-core`, or CI fails. | Nothing. The core is imported directly. |
| What catches a wrong name | A browser test, if one happens to run that line. | The type check, on every file. |
| The rule "new features go into phase 1 first" (D4) | In force. | Replaced: there is one editor. |
| The rule "no build step, no framework, no external request" | In force for `legacy/`. | Replaced: no framework and no outside request without a switch. A build step exists. |
| Adding content | Edit tables inside large files in `legacy/`. | Edit the same tables under `src/`. The [add-content skill](../../.claude/skills/add-content/SKILL.md) is updated. |
| The single gate | `npm run check` | `npm run check`, which now includes the size and dependency checks |

## 2. Target architecture

### 2.1 Package layout

**Recommendation: one package, with folders whose imports are checked by a tool.** Not npm workspaces.

- One `package.json`, one lockfile and one `tsconfig.json` are easier for a part-time maintainer than five.
- Vite builds both pages from one configuration.
- Workspaces pay off when a second consumer installs a package. Nothing here has a second consumer.
- The boundaries still hold, because `npm run check:deps` fails the build when a folder imports what it must not. The check is a small script on the Rolldown parser, which is already installed. It adds no dependency.

| Folder | Holds | May import | Must not import |
|---|---|---|---|
| `src/core/` | Schema, tables, `migrate()`, history, generators, prebuilts, `nav` | Only `src/core/` | Anything else; any browser global. The unit tests run it under Node today. |
| `src/platform/` | `types.ts` (the interface), `web.ts`, `desktop.ts`, `index.ts` | `src/core/` types | `src/editor/`, `src/cloud/`, `src/birdseye/` |
| `src/editor/` | The nine editor objects and `main.ts` | `src/core/`, the platform interface, `src/cloud/index.ts` by dynamic import only | Adapter files; `src/cloud/` internals; `src/birdseye/` |
| `src/birdseye/` | The Bird's-eye page | `src/core/`, the platform interface, `three` | `src/editor/`, `src/cloud/` |
| `src/cloud/` | Sign-in, library, sync, share links, favorites, switches | `src/core/`, the platform interface, `@supabase/supabase-js` | `src/editor/` internals. It receives a small editor port. |
| `supabase/` | `config.toml`, `migrations/`, `tests/database/`, `seed.sql` | - | - |
| `src-tauri/` | The desktop shell | - | - |

The same check holds the four known cycles in an allowlist. The list can shrink. It cannot grow.

### 2.2 Platform layer

The editor uses browser features directly in about twenty places today. The platform layer gathers them behind one interface with two implementations. Line numbers are from the inventory agent at `d8eb383`. The files `07-ui.js` and `08-io.js` did not change between `d8eb383` and `66fbcdc`.

| Capability | Where it lives today | Web adapter | Desktop adapter (Run 3) |
|---|---|---|---|
| Preferences | The `store` helper at `07-ui.js:39` and direct `gridwalk.*` keys | `localStorage`, the same keys | The webview's `localStorage`, the same keys |
| Autosave slot | `gridwalk.autosave.v1` in `08-io.js` | Unchanged | Unchanged |
| Map library (Run 2) | Does not exist | IndexedDB | Files in the app-data folder |
| Open a map file | File input at `head.html:612`; `FileReader` at `08-io.js:119-122`; drag and drop at `08-io.js:224-226` | The same three routes | Native Open window, "Open with", and the shell's drop event |
| Save a map file | `a.download` at `08-io.js:35-37` and again at `08-io.js:96-99`; the hosted-viewer route; the copy dialog | The same three routes | Native Save window. Save remembers the path; Save As asks again. |
| Export a PNG | `toBlob` at `08-io.js:49`; `toDataURL` fallback at `08-io.js:54` | Unchanged | Native Save window, then the bytes are written |
| Open Bird's-eye | `window.open(..., 'fivefootstep3d')` at `07-ui.js:1453`; `postMessage` at `1459`; the listener at `1461`; the `gridwalk.handoff3d` key; refused on `file://` at `1427` | Unchanged | A second app window. Messages travel as shell events. |
| Clipboard | `07-ui.js:1348`, `1374` and `1493` | `navigator.clipboard` | The shell's clipboard plugin |
| Public address for share links | `shareBase()` at `07-ui.js:1366-1369`, which reads `location.protocol` | The same logic | Always the public site address |
| Start-up link | Hash handling at `08-io.js:240`, `253-261` and `268-270` | `location.hash` and `hashchange` | A deep link or a command-line argument, through the same parser |
| Sign-in (Run 2) | Does not exist | A full-page redirect and return | The system browser and a deep link. Email code needs neither. |
| Open an outside link | Anchors | Unchanged | The shell's opener |
| Pointer lock in Walk | `05-raycaster.js:1075` | The browser API | The same API where the shell's engine supports it. A capability flag says so. |
| App facts | Scattered | Version, target name, online state | The same |

Rules for the layer:

1. The web adapter reproduces today's behaviour exactly. Stage R1.7 (platform layer) is a move, not a redesign.
2. `src/platform/index.ts` picks the adapter at build time, so the web bundle carries no desktop code.
3. A contract test suite runs against every adapter. Run 3 is done when the desktop adapter passes the suite the web adapter passes.
4. The `window.claude` hosted-viewer save route stays in the web adapter, dormant. It costs nothing to keep.
5. Preferences and the autosave slot stay synchronous on the web. Today a full disk makes `localStorage` throw inside the click that caused the write, and the editor shows a notice at once. An interface that returned a promise there would lose that notice.
6. Opening the Bird's-eye window and writing to the clipboard start inside the click that asked for them, with no `await` first. Safari refuses both otherwise.

### 2.3 Local-first storage and sync

This section moved to [the accounts plan](2026-12-18-accounts.md#23-local-first-storage-and-sync). It designs the map library, the sync rules and the conflict rule. Nothing in Run 1 builds it. Stage R1.7 (platform layer) still reads it once, because the storage part of the platform interface must be able to carry it later.

### 2.4 Desktop shell

**Recommendation: Tauri 2, if the Run 1 trial passes on the owner's Mac. Otherwise Electron.** Confidence in the recommendation: medium. The one fact that decides it is whether Walk can lock the pointer inside the Mac's built-in web view. The trial answers that with a real build.

| Topic | Tauri 2 | Electron | Confidence |
|---|---|---|---|
| Browser engine | The system's: WebView2 on Windows, WKWebView on Mac | Its own Chromium on both | High |
| Download size | Roughly 2 to 12 MB | Roughly 80 to 200 MB | Medium |
| Same behaviour on both systems | No. The Mac uses the Safari engine, which the WebKit browser tests only approximate. | Yes | Medium |
| Pointer lock in Walk | Works in WebView2. **Unproven in WKWebView**: WebKit bug 244648 reports it does not work. | Works | Low for the Mac; the trial settles it |
| File windows | Dialog and file-system plugins. A path chosen in a dialog is allowed automatically. | Built in | Medium |
| "Open with" for `.json` | `bundle.fileAssociations`; the Mac delivers an "opened" event, Windows passes arguments | Built in | Medium |
| Deep links for sign-in | Deep-link plugin with the single-instance plugin. On the Mac the scheme works only from a bundled build. | Built in | Medium |
| Offline Bird's-eye | Yes. The shell bundles `dist/`. | Yes | High |
| Automatic updates | Updater plugin with its own signing key and an update file on a public address | electron-updater | Medium |
| Automated tests of the packaged app | WebdriverIO with the Tauri service, which covers Windows, Linux and Mac. It is a second test runner beside Playwright. | Playwright's Electron support, which its documentation calls experimental | Medium, read through Context7 |
| Toolchain | Rust, already on the owner's PC; CI needs a Rust cache | Node only | High |
| Licence | MIT or Apache-2.0 | MIT | Low: not confirmed from the projects' own files this session |

**Why the size matters here.** The editor is about 200 KB compressed. A 100 MB download around it is a poor trade unless the Mac forces it.

**Signing.** Unsigned builds come first. Section 6 has the options and costs. The CI steps for signing exist from the first desktop build and are skipped while the secrets are missing.

**Automatic updates** are an owner decision, OD-3 (auto-update). The first desktop release does not need them.

**Two names that must be fixed before the first desktop build.** The bundle identifier and the deep-link scheme, for example `com.prisantlabs.fivefootstep` and `fivefootstep://`. Changing the identifier later orphans the app's stored preferences and maps. They are OD-11 (identifier and scheme).

**File association.** A file named `x.battlemap.json` has the extension `.json` on Windows. The app offers itself under "Open with" for `.json` and does not claim to be the default. A new extension is OD-10 (map file extension).

### 2.5 Switches

| Switch | Turns on | Default at the end of Run 2 |
|---|---|---|
| `library` | "My maps" on this device, and favorites that sort first. No account, no outside request. | Off |
| `accounts` | Sign-in, cloud save and sync, share links. Needs `library`. | Off |

- Each switch has a build-time default, `VITE_FFS_LIBRARY` and `VITE_FFS_ACCOUNTS`, and a runtime override kept in `localStorage`. The override lets the owner try the features on the live site.
- The cloud code is a separate chunk loaded by dynamic import. With `accounts` off, the browser fetches neither the chunk nor anything from Supabase. A browser test asserts it.
- The override survives the sign-in redirect, because it lives in `localStorage` and not in the address.
- Turning a switch on for everyone is a one-line change and the owner's call.

## 3. Accounts and backend

This section moved to [the accounts plan](2026-12-18-accounts.md#3-accounts-and-backend). The section number is kept so that the numbers of sections 4 to 8 do not change.

## 4. Stages

### 4.0 Size, and why three runs

The owner asked why this work is larger than the art and content run when the existing code can be trusted.

| | Art and content run (#103) | This plan |
|---|---|---|
| Measured | 30 pull requests, numbered #104 to #134, merged in about 28.5 hours, from 2026-12-12 17:22 to 2026-12-13 21:49 UTC. Together they added 5,874 lines and removed 758. About half of the run's stages were still open. | - |
| Estimated | About 60 pull requests when it finishes, if the second half is like the first. | About 55 for Run 1, 20 for Run 2 and 12 for Run 3. |
| Confidence | High for the measurement: `gh pr list --state merged --json number,additions,deletions,mergedAt` on 2026-12-13, filtered to #104 and later. Not all 30 belong to the run's own stages. Low for the projection. | Low |

- **Trust makes each step cheap. It does not remove steps.** The editor is nine sections. Each one moves twice: once into a module, once into TypeScript. Each move is its own small pull request, with a mechanical proof that the DM sees no change. No logic is rewritten.
- **Run 1 is mostly moving.** About 30 of its 55 pull requests move code that already works. The rest change how the checks run, upgrade three.js and add guards.
- **Runs 2 and 3 are mostly new.** No trusted code exists yet for accounts or for a desktop shell, so there is nothing to move.
- **The runs differ in what they need from the owner.** Run 1 needs a go or no-go after the spike, one look at Bird's-eye, a yes on five merges that delete files, a pause in content work after the go, and the release yes. One of the five, C1 (core first), stops the editor lane until it is answered. Run 2 needs three outside accounts and a look at new screens. Run 3 needs the owner's Mac and a signing decision.

That last point is the reason for three runs with a release after each. It is OD-1 (run shape) in section 6.

```mermaid
flowchart LR
  subgraph R1["Run 1: web modernization"]
    direction LR
    W0["R1.0 start line"] --> W1["R1.1 groundwork"]
    W1 --> W2["R1.2 spike"]
    W2 --> GO(["go or no-go"])
    GO --> W3["R1.3 the flip"]
    W3 --> W4["R1.4 core first"]
    W4 --> W5["R1.5 peel sections"]
    W5 --> W6["R1.6 TypeScript"]
    W6 --> W7["R1.7 platform layer"]
    W7 --> W9["R1.9 splits"]
    W3 --> W8["R1.8 Bird's-eye"]
    W8 --> TS(["taste stop"])
    GO --> W10["R1.10 CI guards"]
    W9 --> W11["R1.11 documents and release"]
    TS --> W11
    W10 --> W11
  end
  W11 --> R2["Run 2: accounts on the web"]
  R2 --> R3["Run 3: desktop app"]
```

### 4.1 Rules every stage follows

**Every pull request**

1. Branch from the current `main`. One pull request does one thing.
2. Run the stage's proofs locally and paste their output into the pull request.
3. State the editor's size before and after, as D15 (size budget) requires.
4. A second agent re-runs the proofs from a clean checkout of the branch. It does not trust pasted output.
5. Wait for CI. Then run the solo-repo merge check with `--tag`, and merge only on `VERDICT: merge`, with the command the check prints.
6. On `VERDICT: ask JP`, stop that lane, report which check asked and why, and carry on in another lane.
7. Update the state file and send the short report described in section 7.

**The proofs.** [proofs.md](2026-12-13-modernization-run/proofs.md) defines each one, with its command, what a pass looks like and what it cannot see.

| Code | Proof | Command | Passes when |
|---|---|---|---|
| P1 | Unit tests and fingerprints | `npm test`, then `git diff --exit-code <start-sha> -- tests/fingerprints/generators.json` | Every test passes and the diff prints nothing |
| P2 | First person, frame by frame | `npm run fp-ab` | It prints `60 identical, 0 different` |
| P3 | Browser tests and reference screenshots | `npm run e2e`; on CI the job `e2e (chromium)` | Every check passes and the 16 screenshots match. From F2, the suite also computes the 104 generator fingerprints inside the built page. |
| P4 | In-app self-check | Run by the browser scripts that call `IO.selfCheck` (five at `66fbcdc`) | Every entry passes, and the number of entries equals the count recorded at R1.0 (11 at `66fbcdc`). G7 makes both a check that fails the script. |
| P5 | Size | `npm run build-legacy` until R1.3; `npm run check:size` after | Under budget, with before and after in the pull request |
| P6 | Type check | `npm run typecheck` | No errors |
| P7 | Dependency rules | `npm run check:deps` (new in R1.3) | No forbidden import and no new cycle |
| M1 | Move proof | `npm run check:move -- <file>` (new in R1.3) | With its import lines and final export line removed, the file equals the legacy file at the baseline |
| M2 | Import completeness | `npm run check:imports` (new in R1.3) | Every free name in every module is imported or is on the browser-globals list |
| M3 | Types-only proof | `npm run check:types-only -- <file>` (new in R1.3) | With types stripped, the syntax tree equals the tree of the `.js` file it replaced |
| B1 | Bird's-eye, shot by shot | `npm run b3d-ab` (new in R1.8) | Fixed camera shots are pixel-identical between two builds on one machine |
| B2 | Bird's-eye references | `npm run e2e:birdseye` (new in R1.8) | Reference shots match on CI, draw calls are under the limit, and no request leaves the origin |

Three points about these proofs matter more than the rest.

- **M1 alone has a hole, and M2 closes it.** M1 proves a moved file's body is unchanged. It cannot see a missing import, which would fail only when that line runs. M2 lists every free name in each module and fails on any that is neither imported nor a known browser global. `History` is the trap: it is a section and also a browser global. M2 therefore never accepts a section's name as a global.
- **P2 covers first person only.** Bird's-eye has its own proofs, B1 and B2, and is called out in every stage that could touch it.
- **The 16 screenshots show fixed states.** They do not open a file, export a PNG or restore an autosave. Stage R1.1 (groundwork) adds tests for those paths before any of that code moves.
- **The unit tests import the source, and the DM runs the bundle.** From F2 a browser test computes the generator fingerprints inside the built, minified page. During R1.3 the two builds' screenshots are also compared with each other, with no tolerance.
- **A printed result is not a check.** `e2e/editor-regression.cjs` prints its undo, redo and file round-trip verdicts and exits 0 whatever they say (read at `66fbcdc`). G7 in R1.1 fixes that before any proof leans on those scripts.

**The frozen baseline.** `npm run fp-ab` compares `main` with the checkout today. G4 in R1.1 gives the tool a baseline file, `scripts/fp-ab.baseline`. The file holds the word `main` until a go, so the tool still compares `main` with the checkout, and content work is not disturbed while the run rests at the stop. At a go, F1 writes its own merge base into the file. That is the freeze: from then on the tool compares the checkout with one frozen commit, the last one before the conversion starts. The baseline editor is rebuilt from git history with the old `cat` build, so it survives the deletion of `legacy/`. Both sides run on the same machine and browser, as today. The baseline moves only in a pull request of its own that says why. F3 teaches the tool to build a baseline commit with Vite when that commit has no `scripts/build-legacy.sh`, so the baseline can still move after C1 deletes that script. When T10, the last conversion of R1.6, has merged, a one-line pull request sets the file back to `main`. The tool then compares `main` with the checkout again, both built by Vite. CI runs `fp-ab` only while the file names a commit. At other times it stays a command run by hand, as today, so an art pull request under D12 (art pull requests may change Normal first person) is not blocked.

**Lanes and shared files**

| Lane | Owns |
|---|---|
| A, editor | `legacy/`, `src/core/`, `src/editor/`, `src/platform/`, root `index.html`, `vite.config.ts`, `tsconfig.json` |
| B, Bird's-eye | `prototypes/spike3d/`, `src/birdseye/`, `birdseye/`, `e2e/birdseye-*.cjs` |
| C, tooling | `scripts/`, `e2e/` (the rest), `.github/`, `docs/` |
| D, backend (Run 2) | `supabase/`, `src/cloud/` |
| E, desktop (Run 3) | `src-tauri/`, `src/platform/desktop.ts` |

- At most two lanes write at once, each in its own worktree. A second lane sets `FFS_E2E_PORT`, so its browser tests do not collide with the first lane's.
- A workflow invocation runs its items at the same time. Two pull requests share an invocation only when they change no file in common and neither one's proof depends on the other. Where an order matters, each pull request gets its own invocation. The one that merges second is rebased first, and its proofs are run again.
- `package.json` and the lockfile: one open pull request at a time may change them. The lockfile is never merged by hand. It is regenerated with `npm install` after a rebase. A pull request that waits for the owner's yes does not hold this slot. After the yes it is rebased, its lockfile is regenerated and its proofs are run again.
- A lane that needs a change in another lane's file asks for it as that lane's next small pull request. The one exception is BE1 in stage R1.8, which names the outside files it edits.
- The allow-files of M1 and M3 are written in F1 and then frozen. A later pull request that needs a new entry stops and reports. A verifier reports any change to an allow-file.
- `CHANGELOG.md`: a conversion pull request adds no line, because the DM sees no change. The last pull request of each stage adds one line under "For developers".

**Merges that will ask the owner.** The merge check asks whenever a merge deletes a file, or removes more than 200 lines beyond what it adds. Renames do not count; the check reads them with `git diff -M` (high confidence, read in `merge-check.py`). The check asks at each merge, so the owner cannot answer these in advance. Five pull requests in Run 1 will ask:

| Pull request | Stage | Why the check asks | What waits for the answer |
|---|---|---|---|
| F4, retire the React files | R1.3 (the flip) | It deletes seven files under `src/` and `e2e/app-smoke.cjs`. | T11 (types complete), and nothing before it. The React files are type-checked through `src/core/index.ts` until F4 removes them, so T11 merges after F4. F4 is the last pull request of its stage on purpose. |
| C1, core first | R1.4 (core first) | It deletes `sync-core.mjs`, `build-legacy.sh`, `head.html` and `foot.html`, and replaces 2,231 generated lines with four. | **Lane A.** R1.5 builds on C1. Lanes B and C continue. |
| S6, legacy gone | R1.5 (peel sections) | It deletes the build plugin that joined the sections. | Nothing. The plugin joins nothing after S5. |
| T11, types complete | R1.6 (TypeScript) | It deletes `src/core/gridwalk-core.js` and `gridwalk-core.d.ts`. | Nothing before R1.9. R1.7 continues. |
| BE4, references and limits | R1.8 (Bird's-eye) | It deletes `prototypes/spike3d/package.json` and its lockfile, and any spike test script that was dropped, not moved. | Nothing |

Before a pull request opens, its verifier predicts the check's answer from the deleted files and the net line count against the merge base. A surprise ask is therefore caught early and reported.

The run never raises the deletion limit and never skips the check. While C1 waits, the editor lane is idle. That is the one place in Run 1 where the owner's answer sets the pace.

**When to stop and ask the owner**

- A proof fails twice: once as written, and once after one retry on a stronger model.
- A fix would need a change in behaviour, a change to a generated map, or a change to the save format.
- A reference screenshot differs and the cause is not understood.
- A step would add a dependency whose licence is not on the allowed list.
- Anything needs a secret, an outside account, a tag, a release or a site publish.

### Run 1: web modernization

#### R1.0 (start line)

- **Goal.** Confirm the ground the plan stands on, and record the decisions.
- **Lane.** C.
- **Pull requests.** One, documents only: the decisions of 2026-12-13 and 2026-12-14 in `docs/TRANSITION.md`; the backlog rows from [backlog-rows.md](2026-12-13-modernization-run/backlog-rows.md); this plan's row in `docs/plans/README.md`, marked with how far the owner's approval reaches.
- **Other work.** Re-measure the starting table. Run [tools/loadtime-audit.mjs](2026-12-13-modernization-run/tools/loadtime-audit.mjs) with `--gate` and compare its four lines with the golden file beside it. Record the number of entries `Gridwalk.IO.selfCheck()` returns. Create the label `run: modernization-2026-12`. Create the tracking issue from its draft, and the sub-issues for the stages the approval covers; the rest are created at a go. Run one reference check of the outlines for the approved stages: every path and command, against the code as it now is. Copy [state.md](2026-12-13-modernization-run/state.md) to `_local/runs/<date>-modernization/state.md` and record `<start-sha>`.
- **Acceptance criteria.**
  1. #103 (art and content run) is closed, or the owner's override is quoted in the state file.
  2. This plan, `docs/learn/editor-structure/` and `docs/research/2026-12-13-threejs-addons.md` with its folder are committed. They were untracked on 2026-12-13.
  3. `npm run check`, `npm run e2e` and `npm run fp-ab` pass on the untouched start commit.
  4. Every row of the starting table is re-measured, and each difference is noted.
  5. The audit's `--gate` output equals `tools/loadtime-audit.golden.txt`, line for line.
  6. The owner's approval is quoted in the state file, with how far it reaches: the first slice, R1.0 to R1.2, or more.
  7. The reference check finds no missing path or command in the approved stages' outlines, or each one is corrected in the outline before its stage starts.
- **Rollback.** Revert the one pull request.
- **Estimate.** One pull request, one to two hours. Low confidence.
- **Agents.** One scout (haiku, low) re-measures. One writer (sonnet, medium) drafts the documents pull request. One reference checker (sonnet, medium) tests the approved outlines against the code, because the run may start long after the plan was written.
- **Stop if.** The plan is not committed on `main`, a proof fails on the untouched start commit, or the gate output differs from the golden file.
- **Workflow.** [r1-00-start-line.md](2026-12-13-modernization-run/workflows/r1-00-start-line.md)

#### R1.1 (groundwork): make every check independent of how the editor is built

- **Goal.** Change the test harness while the build is still `cat`. The built editor stays byte for byte the same, so an unchanged file proves the harness changes are safe.
- **Lanes.** A and C.

| # | Pull request | Files | Built editor changes? |
|---|---|---|---|
| G1 | Closing tags move out of `08-io.js` into `legacy/foot.html` | `legacy/08-io.js`, `legacy/foot.html`, `scripts/build-legacy.sh` | No. The sha256 of `dist-legacy/gridwalk.html` is identical. |
| G2 | Tests for the paths no test covers | `e2e/editor-seams.cjs` (new), a v1 save fixture | No |
| G3 | Browser tests open the editor over HTTP | `e2e/serve.cjs` (new), `e2e/browser.cjs`, every `e2e/editor-*.cjs` script (13 at `66fbcdc`), one reference image | No |
| G4 | `fp-ab` no longer depends on the build | `scripts/fp-ab.cjs`, `scripts/fp-ab.baseline` (new), `legacy/05-raycaster.js`, `.github/workflows/e2e.yml` | Yes, by one small test hook |
| G5 | The load-order measurement becomes a test | `tests/section-deps.test.ts` (new), `package.json` | No |
| G6 | Take the React app out of the checks and the site; move the sample maps | `package.json` (the `e2e:app` script), `.github/workflows/e2e.yml`, `scripts/build-site.mjs`, `public/maps/` moved to `tests/fixtures/maps/`, `tests/core.test.ts` | No. The site's `/next/` becomes a redirect page. No file is deleted; F4 does that in R1.3. |
| G7 | Printed results become checks | `e2e/editor-regression.cjs`, and any other script that prints a verdict without failing on it | No |

- **What G2 tests.** Opening an old save through the file picker. The pixels of a PNG export. Dropping a map file on the page. The Copy JSON dialog and the Ctrl+C path. Autosave restore after a reload. A round trip of the preference keys `ambience`, `collapsed`, `libOpen` and `newMapStarter`. A sweep that draws every icon and every sprite once. The exact list of `gridwalk.*` keys the editor writes.
- **Order.** G1 and G6 first. Then G2 and G5. Then G7, G3 and G4, one at a time: all three edit the browser scripts, and G4 is the only one that changes the built editor.
- **What G3 changes.** A small server on `127.0.0.1` serves the built editor at the path `/`. Every later build is served at that same path, because the Share dialog prints the page's path and one reference screenshot shows it. The port has a fixed default, and `FFS_E2E_PORT` overrides it. A shared helper waits for `window.Gridwalk` and the first paint, and replaces the fixed 400 to 500 ms waits after each page load. The check at `editor-fp-modes.cjs:132-133` becomes "every request is same-origin, `data:` or `blob:`". The Share dialog now shows the test address, so `q1-share-dialog.png` changes once.
- **What G4 changes.** The frame hook that `fp-ab` injects by text replacement becomes a small built-in test hook on `Raycaster`. `scripts/fp-ab.baseline` is added holding the word `main`, which means "compare with `main`", as today. A commit in the file means "compare with that commit". The freeze comes at a go. The Chromium CI job runs `fp-ab` only while the file names a commit, with `fetch-depth: 0` so that commit is reachable.
- **What G7 changes.** Each verdict a browser script prints, such as `redo-identical` and `file-roundtrip-identical`, becomes a check that fails the script. One more check asserts the number of self-check entries.
- **Acceptance criteria.**
  1. For every pull request but G4, `sha256sum dist-legacy/gridwalk.html` equals the value built from that pull request's merge base. G4 changes the built file on purpose, so no pull request compares with a commit from before its own start.
  2. Each G2 test is shown to fail once when its feature is broken on purpose. The pull request lists the eight demonstrations.
  3. After G3, no editor script loads a `file://` page, and `q1-share-dialog.png` is the only reference that changed.
  4. After G4, `npm run fp-ab` prints `60 identical, 0 different` twice: once the old way with the text hook, and once the new way.
  5. After G5, the test fails when a load-time reference between application sections is added, meaning any difference from the golden file. The pull request shows it once. A new load-time reference into the core does not fail it.
  6. After G6, `_site/next/index.html` is a redirect page, no CI step runs the React app's test, and the pull request deletes no file.
  7. After G7, each new check is shown to fail once with its result forced to false.
  8. After G4, the tool compares with a named commit when the baseline file holds one. The pull request shows it once on a scratch branch.
- **Proofs.** P1 to P5 on every pull request. P2 is the proof that matters for G4.
- **Rollback.** Each pull request reverts on its own. None changes what the editor does.
- **Estimate.** Seven pull requests, seven to ten hours. Low confidence.
- **Agents.** Per pull request, one implementer (sonnet, medium) and one verifier (haiku, low) that re-runs commands and compares hashes. G2 and G4 also get a reviewer (sonnet, medium) that checks the tests are real.
- **Owner ask.** None. The deletions wait for F4 in R1.3.
- **Stop if.** The sha256 changes in a pull request that should not change it.
- **Workflow.** [r1-01-groundwork.md](2026-12-13-modernization-run/workflows/r1-01-groundwork.md)

#### R1.2 (spike): a throwaway trial of the Vite build and a desktop shell

- **Goal.** Test the two riskiest assumptions before any real conversion: that the editor works as modules, and that it works inside a desktop shell on the Mac.
- **Lane.** A for the build half, E for the shell half. Both work on the branch `spike/modernization`, which is never merged.
- **Pull requests.** One, documents only: the report `docs/research/<date>-modernization-spike.md`, and the lines of `AGENTS.md`, `docs/TESTING.md` and `README.md` that the first slice made untrue.

| Criterion | Passes when |
|---|---|
| S-B1 | Vite builds the editor from the nine sections joined by a small plugin, and P2, P3 and P4 pass against that build. |
| S-B2 | The same proofs pass with `04-render2d.js` as a real module. The load-order prediction holds. |
| S-B3 | Two builds on one system are byte-identical. A Windows build and a Linux build are compared, and the result is recorded either way. |
| S-B4 | The inline style block of the built page is byte-identical to `head.html`'s, or the 16 screenshots match. |
| S-B5 | M3 passes on `02-history.js` converted to TypeScript, and it catches a planted runtime change. TypeScript 7.0.2 accepts `erasableSyntaxOnly`. |
| S-B6 | The bundle's raw and compressed sizes are measured. They become the proposed budget. |
| S-B7 | M2 catches a planted missing import of `History`. |
| S-B8 | With a switch off, the page fetches no extra chunk. The trial uses a dummy chunk. |
| S-B9 | An import written with no file extension still resolves after its target is renamed from `.js` to `.ts`, while the importer is still `.js`. It is tried under `vite build`, `vitest` and `tsc --noEmit`. |
| S-B10 | With the four core files as modules behind a hand-written `src/core/gridwalk-core.js`, `npm run typecheck` and `npm test` pass with `gridwalk-core.d.ts` unchanged. It is tried with `allowJs` off and with it on. |
| S-D1 | The built editor loads in the Tauri shell on Windows and on the Mac with no console error, and the self-check passes with the recorded count. |
| S-D2 | Walk locks the pointer on Windows. On the Mac, the owner tries the build CI produced, or the WebdriverIO check runs. |
| S-D3 | A preference survives an app restart. The page's origin is recorded. |
| S-D4 | A native Save window writes a map file, and a native Open window reads it back byte for byte. |
| S-D5 | Bird's-eye opens in a second window with the network off and receives the map. |
| S-D6 | A deep link reaches the running app on Windows, and on the Mac from the bundled build. |
| S-D7 | Installer sizes and start-up times are recorded. |

- **Acceptance criteria.**
  1. The report gives a pass or fail for each criterion, with the command and its output.
  2. S-B1, S-B2, S-B5, S-B7, S-B9 and S-B10 pass. These six gate the run. If only S-B9 or S-B10 fails, the judge names the import convention and the type route that did work, and stages R1.4 and R1.6 are corrected before they start.
  3. The S-D results are recorded. They inform OD-2 (shell choice) and do not gate Run 1.
  4. If S-D2 fails on the Mac, the same S-D checks are run once on Electron, and the report compares the two.
  5. `AGENTS.md`, `docs/TESTING.md` and `README.md` describe the repository as it stands at the stop. A reference check finds no broken command or path in the changed lines.
- **Rollback.** Nothing merges but a report.
- **Estimate.** Four to six hours, with a hard limit of one working day. Low confidence.
- **Agents.** Two implementers in parallel worktrees (sonnet, medium). One verifier for each half (haiku, low) re-runs the recorded commands. One judge (opus, high) reads both results and writes the verdict, because the verdict drives decisions.
- **Stop if.** S-B1 or S-B2 fails. The conversion design is then wrong, and the run stops for a re-plan.
- **Workflow.** [r1-02-spike.md](2026-12-13-modernization-run/workflows/r1-02-spike.md)

#### The go or no-go stop (after R1.2)

The owner decided on 2026-12-14 that Run 1 stops here. No stage past R1.2 starts, in any lane, until the owner's answer is quoted in the state file. The wait may be long, so the repository must be able to rest here while content work goes on.

- **What the first slice leaves behind.** Tests for the paths no test covered. Printed verdicts that fail their scripts. Browser tests over HTTP. A build-independent `fp-ab` that still compares with `main`. The load-order test. The React app out of the checks and the site. The spike report, and the spike branch, unmerged. Documents that match the repository. The built editor differs from the start commit only by G4's test hook.
- **The first slice is done when** every acceptance criterion of R1.0, R1.1 and R1.2 holds; `npm run check`, `npm run e2e` and `npm run fp-ab` pass on `main`; and the go or no-go report exists.
- **The report.** The orchestrator writes `_local/runs/<date>-modernization/go-no-go.html`. It is a decision page in plain words, and its head carries `<meta name="doc-kind" content="decision-walkthrough">`. Section 7 lists what it holds.
- **The owner's choices.** Go: all of Run 1, as this plan describes it. A smaller cut: the report prices at least one, which is R1.3 to R1.5 and R1.8, with R1.6, R1.7 and R1.9 left for later. No: the repository stays as the first slice left it. This is OD-19 (go or no-go) in section 6.
- **At a go.** The owner also answers OD-12 (one-file copy) and OD-18 (content pause). The orchestrator re-measures the starting table and the load-order gate on the current `main`. It runs one reference check of the outlines for the stages that will run, and it creates their sub-issues. F1 then writes the freeze. A choice other than the whole of Run 1 first gets a short written amendment to this plan, which the owner approves.
- **At a no.** The tracking issue closes with a note. The React files stay, unused, as they are today. Retiring them without the flip is a small task of its own, and the report prices it. Nothing in the first slice needs undoing.
- **While the run rests.** No commit is frozen and no pause is in force. `fp-ab` stays a command run by hand. Content pull requests merge as usual.
- **Agents, at a go.** One scout (haiku, low) and one reference checker (sonnet, medium).

#### R1.3 (the flip): Vite builds the editor

- **Goal.** The editor the DM uses is built by Vite, from the same unchanged section files. The old build stays alive for this one stage, so the two can be compared.
- **Lanes.** A, with C for the tools.
- **Starts only after.** The owner's go, with OD-12 (one-file copy) and OD-18 (content pause) answered. See the go or no-go stop above.

| # | Pull request | Files |
|---|---|---|
| F1 | The proof tools, each with a test that plants a defect | `scripts/check-move.mjs`, `check-imports.mjs`, `check-types-only.mjs`, `check-size.mjs`, `check-deps.mjs`, `size-budget.json`, the two allow-files, `package.json`, and `scripts/fp-ab.baseline` (the freeze: F1 writes its own merge base into it) |
| F2 | The flip | Root `index.html` (a copy of `head.html` with a module script tag), `src/editor/main.js`, `scripts/vite-sections.mjs` (the joining plugin), `vite.config.ts`, the browser tests' target option, `e2e/editor-fingerprints.cjs` (new), `.github/workflows/e2e.yml` |
| F3 | The new build becomes the default | `package.json` scripts, `scripts/build-site.mjs`, `scripts/fp-ab.cjs`, `e2e/site-smoke.cjs` (new) |
| F4 | Retire the React files | The seven files section 1.2 marks "Retire", `e2e/app-smoke.cjs`, the five packages and their type packages, the `jsx` option in `tsconfig.json`, one block in `tests/core.test.ts` |

- **Acceptance criteria.**
  1. In one CI job, the browser tests pass against the old build and against the Vite build. Each of the 16 screenshots from one build equals its pair from the other with no tolerance, and both sets match the references.
  2. `npm run fp-ab` with the Vite build as candidate prints `60 identical, 0 different`.
  3. `window.Gridwalk` has the same nine members.
  4. The page loads over HTTP under a subpath and makes no request to another origin.
  5. `tests/share-link.test.ts` and `tests/share-link-fuzz.test.ts` pass, and the browser test of the share hash passes against the Vite build.
  6. `size-budget.json` holds the measured sizes plus 15 percent, and `npm run check` runs `check:size`.
  7. A test keeps `index.html` and `legacy/head.html` identical apart from the script tag, until R1.4 removes the old file.
  8. `e2e/site-smoke.cjs` opens the assembled `_site/` under `/ttrpg-five-foot-step/` and finds the editor, the Bird's-eye page and the redirect pages.
  9. `e2e/editor-fingerprints.cjs` computes the 104 generator fingerprints inside the built page, and they equal `tests/fingerprints/generators.json`.
  10. `npm run fp-ab` is run once more with High detail pinned, against the Vite build. The result is recorded.
  11. `scripts/fp-ab.cjs` builds a baseline from a commit that has no `scripts/build-legacy.sh`. The pull request shows it once.
  12. After F4, `package.json` lists none of the five packages, and `npm run check` passes.
  13. After F1, `scripts/fp-ab.baseline` names F1's merge base, and the Chromium job runs `fp-ab` against that commit.
- **Proofs.** P1 to P7.
- **Rollback.** Revert F3, then F2. The old build is intact throughout this stage.
- **Estimate.** Four pull requests, five to seven hours. Low confidence.
- **Agents.** Implementer (sonnet, medium) and verifier (haiku, low) per pull request. One reviewer (sonnet, medium) checks each proof tool's planted-defect test.
- **Owner ask.** F4 deletes files. T11 in R1.6 merges after it. Nothing earlier waits for it.
- **Stop if.** A screenshot differs between the two builds and one retry does not find the cause. New references are never accepted to hide a difference.
- **Workflow.** [r1-03-flip.md](2026-12-13-modernization-run/workflows/r1-03-flip.md)

#### R1.4 (core first): the four core files become real modules

- **Goal.** The editor and the tests import the same four core modules. The generated copy and its drift check are deleted.
- **Lane.** A.

| # | Pull request | Files |
|---|---|---|
| C0 | Every test imports the core through `src/core` only | `tests/door-window-types.test.ts` |
| C1 | Core first | `git mv` of `legacy/01-model.js`, `01b-library.js`, `02-history.js` and `06-generators.js` to `src/core/model.js`, `library.js`, `history.js` and `generators.js`; `src/core/gridwalk-core.js` reduced to four hand-written lines that re-export the modules; the joining plugin; deletion of `scripts/sync-core.mjs`, `scripts/build-legacy.sh`, `legacy/head.html` and `legacy/foot.html`; `.github/workflows/ci.yml`; the commands list in `AGENTS.md` |

- **Why one pull request.** `sync-core.mjs` and the `cat` build both read the four legacy files. Moving the files breaks both, so they go in the same change.
- **How the core is reached.** `src/core/index.ts` stays the one door. It re-exports `./gridwalk-core.js` and `./nav`, as today. `gridwalk-core.d.ts` keeps typing that file, so the tests and `nav.ts` need no change and `allowJs` stays off. Imports between modules carry no file extension, so a later rename from `.js` to `.ts` changes no importer. Spike criteria S-B9 and S-B10 test both points first.
- **Acceptance criteria.**
  1. Before the generated core is replaced, a one-time check compares it with the new modules. Every name the generated core exported is still exported, with the same text for every function and equal JSON for every table. The modules also export names the generated core never did, because the editor's sections use them. Those are listed. The pull request records the result.
  2. M1 passes for each of the four files.
  3. M2 passes for the four modules and for the joined remainder.
  4. `ci.yml` has no step that runs `sync-core`.
  5. `AGENTS.md` no longer names `npm run sync-core` or `npm run build-legacy` as commands to run.
  6. P1 to P7 pass. P1 carries the weight here: the 104 fingerprints and the map sweep run on the new modules.
  7. `npm run typecheck` and `npm test` pass, and both reach the core through `src/core/index.ts`.
- **Rollback.** Revert C1. It restores the generated core and the old build.
- **Estimate.** Two pull requests, two to three hours. Low confidence.
- **Agents.** Implementer (sonnet, medium), verifier (haiku, low), and one reviewer (sonnet, medium) for the export comparison.
- **Owner ask.** C1 deletes files and removes about 2,200 generated lines. Lane A waits for the answer, because R1.5 builds on C1.
- **Stop if.** A name the generated core exported is missing or differs.
- **Workflow.** [r1-04-core-first.md](2026-12-13-modernization-run/workflows/r1-04-core-first.md)

#### R1.5 (peel sections): each application section becomes a module

- **Goal.** One section leaves the joined remainder per pull request, until nothing is joined.
- **Lane.** A.

| # | Pull request | New file | Note |
|---|---|---|---|
| S1 | Render2D | `src/editor/render2d.js` | It uses only the core. |
| S2 | Raycaster | `src/editor/raycaster.js` | It reads `Render2D.kit` at load, so Render2D must already be a module. |
| S3 | IO | `src/editor/io.js` | Its last lines, the `window.Gridwalk` hook and the `start()` call, move to `src/editor/main.js`. |
| S4 | UI | `src/editor/ui.js` | The largest file. |
| S5 | Editor, with `Bus` and `TOOLS` | `src/editor/editor.js` | Last, as the brief requires. Every other section already imports it. |
| S6 | Legacy gone | - | Delete the joining plugin and the empty `legacy/` folder. |

- **How a peel works.** `git mv` the file. Add its import lines at the top and one export line at the bottom. Import paths carry no file extension. Change nothing else. A section that is still joined imports the peeled ones, and the peeled ones import from the joined remainder. Those cycles are safe, because the measurement found one load-time use between application sections, `Render2D.kit`, and the peel order handles it. The bootstrap is peeled last. Load-time uses of the core are safe in any order, because the core is already real modules.
- **Acceptance criteria, each pull request.**
  1. M1 passes for the moved file. The only allowed edit is the move of IO's last lines in S3. The allow-file has listed it since F1, and no pull request in this stage edits that file.
  2. M2 passes for every module.
  3. The section-dependency test passes, and its allowlist of joined sections is one shorter.
  4. `window.Gridwalk` still has its nine members.
  5. P1 to P7 pass.
- **Acceptance criteria, the stage.** `git ls-files legacy` prints nothing, and `scripts/vite-sections.mjs` is gone.
- **Rollback.** Revert the one pull request. Earlier peels do not depend on later ones.
- **Estimate.** Six pull requests, six to nine hours. Low confidence.
- **Agents.** Implementer (sonnet, medium) and verifier (haiku, low) per pull request.
- **Owner ask.** S6 deletes a file. Nothing waits for it.
- **Stop if.** A load-order error appears. The fallback is used once: each module exports an `init` function, and `main.js` calls them in today's order. If that also fails, stop.
- **Workflow.** [r1-05-peel.md](2026-12-13-modernization-run/workflows/r1-05-peel.md)

#### R1.6 (TypeScript): file by file, types only

- **Goal.** Every file under `src/` is TypeScript under `strict`. No file's behaviour changes, and a tool proves it.
- **Lane.** A. Core files and editor files can run as two lanes, because they share no file.

| # | Pull request | Files |
|---|---|---|
| T0 | The shared types and the compiler options | `src/core/types.ts`, `src/editor/types.ts`, `tsconfig.json` |
| T1 to T4 | Core: `history`, `library`, `model`, `generators` | One file each. `history` is the pilot, at 109 lines. |
| T5 to T10 | Editor: `io`, `render2d`, `raycaster`, `editor`, `ui`, `main` | One file each |
| T11 | Types complete | Delete `src/core/gridwalk-core.js` and `gridwalk-core.d.ts`. `src/core/index.ts` re-exports the four modules, `types.ts` and `nav`. `nav.ts` imports from `./model` and `./types`. The two import lines in `tests/door-window-types.test.ts` that name `gridwalk-core` name `../src/core`. Turn `allowJs` off. Total the ledger. No test assertion changes. T11 merges after F4. |

- **T0 in detail.** The cross-section surface is about 113 members: 47 that UI calls on Editor, and the rest spread across the other pairs (measured at `66fbcdc`). An Opus agent writes interfaces for that surface first, so each file can be typed without waiting for the others. `src/core/types.ts` takes its types from `gridwalk-core.d.ts`, so the names the tests use keep their types when T11 removes that file. `tsconfig.json` gains `erasableSyntaxOnly` and, for the transition, `allowJs`. `noUnusedLocals` and `noUnusedParameters` are turned off for `src/core` and `src/editor`, because deleting unused code is a runtime edit. A backlog row turns them back on.
- **Rules for a conversion.**
  1. Add types only: annotations, `interface`, `type`, `import type`, `as`, `satisfies`, generics and `!`.
  2. No renames, no reordering, no deleted code and no new runtime checks.
  3. Where a type will not fit, use `// @ts-expect-error` with a reason, or a named `any`, and record it in `types-ledger.json`. Never change the code to please the compiler.
  4. A real bug found on the way goes into `findings.md`. It is fixed later, in its own pull request, with its own test.
- **Acceptance criteria, each pull request.**
  1. M3 passes: with types stripped, the syntax tree equals the tree of the `.js` file it replaced.
  2. P1 to P7 pass.
  3. The ledger is updated, and the pull request states the count of `any` and `@ts-expect-error` for the file. The orchestrator writes `types-ledger.json` and `findings.md` from each implementer's return, so two conversions never edit them at once.
  4. No importer of the converted file changes. The one exception is T10: the page's script tag names `main.ts`.
- **Acceptance criteria, the stage.**
  1. `git ls-files "src/**/*.js"` prints nothing, and `allowJs` is off.
  2. The ledger's total is reported, and it may only fall after this stage.
  3. Each entry in `findings.md` is filed as an issue.
  4. [#53 (convert 01-model.js to TypeScript)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/53), closes with T3.
  5. After T10 merges, a one-line pull request sets `scripts/fp-ab.baseline` back to `main`. That ends the freeze and the content pause. It does not wait for T11, so the owner's yes on T11 never lengthens the pause.
- **Rollback.** Revert the one pull request. A `.ts` file and its `.js` ancestor are the same program.
- **Estimate.** Twelve pull requests, 12 to 20 hours. Low confidence.
- **Agents.** T0: one designer (opus, high) and one checker (sonnet, medium) that tests the interfaces against the measured cross-file members. Each file: one implementer (sonnet, medium) and one verifier (haiku, low) that runs M3 and the proofs. The three largest files also get a reviewer (sonnet, high) that grades the types against a short rubric.
- **Owner ask.** T11 deletes two files. It also waits for F4, because the React files read their types through `src/core/index.ts`. R1.7 continues meanwhile.
- **Stop if.** M3 fails for a reason that is not in the allow-file. Or one file needs more than 40 suppressions: an Opus agent then proposes a typing approach for that file, once.
- **Workflow.** [r1-06-typescript.md](2026-12-13-modernization-run/workflows/r1-06-typescript.md)

#### R1.7 (platform layer)

- **Goal.** The editor reaches the browser only through `src/platform/`. On the web nothing changes.
- **Lane.** A.

| # | Pull request | Moves |
|---|---|---|
| L0 | The interface, the contract tests and the list of call sites | `src/platform/types.ts`, `tests/platform-contract.ts` |
| L1 | Storage | Preferences and the autosave slot |
| L2 | Files | Open, Save, PNG export, drag and drop |
| L3 | The rest | Clipboard, the Bird's-eye window, the share address, the start-up link, outside links, the pointer-lock flag |
| L4 | The guard | A rule in `check:deps` that forbids the listed browser features outside `src/platform/`; the desktop stub; the build-time choice of adapter |

- **Acceptance criteria.**
  1. The G2 tests from R1.1 pass unchanged after every pull request. They were written before this code moved.
  2. The contract tests pass on the web adapter in Chromium, Firefox and WebKit.
  3. The list of `gridwalk.*` keys is unchanged.
  4. After L4, `npm run check:deps` fails when a file outside `src/platform/` uses `localStorage`, `navigator.clipboard`, `window.open`, a download link or `location.hash`.
  5. The web bundle contains no desktop adapter code.
  6. P1 to P7 pass.
  7. A contract test replaces storage with a stub that throws `QuotaExceededError`. The editor shows today's notice inside the same click, for the Bird's-eye handoff and for autosave.
  8. The web adapter starts `window.open` and each clipboard write before it returns, with no `await` first. A contract test asserts it with a spy. The owner's release checklist adds one hand check in Safari: open Bird's-eye in a new tab.
- **Rollback.** Revert the one pull request.
- **Estimate.** Five pull requests, 8 to 12 hours. Low confidence.
- **Agents.** L0: one scout (haiku, low) lists the call sites; then one designer (opus, high); then one challenger (opus, high) that attacks the interface against the desktop column of section 2.2, against rules 5 and 6 of that section, and against one case from Run 2: a start-up link whose key this build does not know, arriving before an optional chunk has loaded; then one checker for each objection (sonnet, medium; at most six) that tests it against the code. L1 to L4: implementer (sonnet, medium) and verifier (haiku, low).
- **Stop if.** A G2 test must change to pass. That means behaviour changed.
- **Workflow.** [r1-07-platform-layer.md](2026-12-13-modernization-run/workflows/r1-07-platform-layer.md)

#### R1.8 (Bird's-eye): into Vite, then onto current three.js

- **Goal.** Bird's-eye is built by Vite from modules, runs on the npm three.js, works offline, and is ready for the add-ons.
- **Lane.** B. It starts after R1.3 and runs beside lane A.

| # | Pull request | What it does | Proof |
|---|---|---|---|
| BE0 | Harness on r128 | Fixed camera shots, the `b3d-ab` tool, the spike's checks moved to `e2e/birdseye-*.cjs`, an inventory of what #98 to #101 shipped | The tool reports identical when it compares a build with itself |
| BE1 | Lift to modules, still on r128 | `src/birdseye/*.js`, `birdseye/index.html`, r128 from npm under the alias `three-r128`, a redirect page at the old path | Proof B1: pixel-identical to BE0 |
| BE2 | Upgrade to the `three` in `package.json` | The migration list below, a re-tune, a drift report, the prototype round | The owner's eye, at the taste stop |
| BE3 | TypeScript and the add-on seam | `src/birdseye/*.ts`; an effect composer that is wired but bypassed | Proof B1: identical with the seam present and absent |
| BE4 | References and limits | Reference shots in CI, the draw-call limit re-measured, the r128 alias removed, `prototypes/spike3d/package.json` and its lockfile deleted | Proof B2 |

- **Names.** The pull requests are BE0 to BE4. B1 and B2, in the last column, are proofs from section 4.1.
- **The migration list for BE2** (from the three.js research agent, medium confidence).
  1. The global `THREE` becomes imports.
  2. `outputEncoding` becomes `outputColorSpace`.
  3. Colour management is on by default since r152, so the `.convertSRGBToLinear()` call in `mat()` goes.
  4. `texture.encoding` becomes `colorSpace = SRGBColorSpace`, at two places.
  5. Light units changed in r155. Hemisphere and directional lights scale by π. Point-light falloff changed and is re-tuned by eye.
  6. `PCFSoftShadowMap` is deprecated in favour of `PCFShadowMap`.
  7. The page overrides `shadowMap.render`. The agent measures whether the override is still needed, and keeps, rewrites or drops it.
- **The taste stop.** After BE2, one prototype round in `_local/designs/<date>-birdseye-upgrade/round-1.html` shows before and after pairs drawn by the renderer. The owner looks once and annotates. Lanes A and C keep working while the round waits. Section 7 says more.
- **Acceptance criteria.**
  1. BE1: `npm run b3d-ab` reports every shot identical, and the page loads from `dist/` with the network off.
  2. BE2: each of the seven items is handled or recorded as not applicable, and the drift report is attached.
  3. BE3: the owner's choice is applied; `src/birdseye/` type-checks; one import from `three/addons` is proven to build.
  4. BE4: `npm run e2e:birdseye` runs in the Chromium job; the draw-call limit is `floor(measured × 1.25)`, as today; `npm ls three` shows one version.
  5. A browser test opens Bird's-eye from the editor, sees the map arrive, and sees the close message return.
  6. The editor's own proofs, P1 to P7, pass.
  7. BE1 is the one pull request that leaves lane B. It edits four named files outside it: the page list in `vite.config.ts`, the `three-r128` alias in `package.json`, `size-budget.json`, and the lines of `scripts/build-site.mjs` that copy `prototypes/spike3d/`. It also edits the one line in the editor that names the Bird's-eye path. It takes the `package.json` slot, and lane A rebases after it merges.
- **Rollback.** Revert the one pull request. The redirect page keeps old links alive either way.
- **Estimate.** Five pull requests, 10 to 16 hours, plus the wait at the taste stop. Low confidence.
- **Agents.** One scout (haiku, low) for the inventory. Implementer (sonnet, medium) and verifier (haiku, low) per pull request. If the BE2 re-tune fails once, it is retried by an Opus agent with the failure described.
- **Owner ask.** The taste stop after BE2. BE4 deletes files, and nothing waits for it.
- **Stop if.** BE1 cannot reach identical shots after one retry. Or frame time or draw calls stay more than 25 percent over the limit after tuning.
- **Workflow.** [r1-08-birdseye.md](2026-12-13-modernization-run/workflows/r1-08-birdseye.md)

#### R1.9 (splits): cut the largest modules at pure seams

- **Goal.** The tables that content work edits most get their own files. This stage is optional and bounded.
- **Lane.** A. At most six pull requests.
- **Seams, in order.** The catalog, terrain and setting tables out of `model.ts`. The icons out of `render2d.ts`. The sprites and textures out of `raycaster.ts`. The dialogs out of `ui.ts`, only if budget remains.
- **A pure seam** is a table or a stateless helper. A cut that needs shared mutable state, or changes the order in which code runs, is not pure. It is skipped and becomes a backlog row.
- **Acceptance criteria.**
  1. A moved-lines check passes: every line in a new file came from the old file, and the old file lost exactly those lines. The first split adds this check as a mode of `scripts/check-move.mjs`, with a test that plants an edited line.
  2. P1 to P7 pass, and B1 passes if a Bird's-eye file is cut.
  3. The [add-content skill](../../.claude/skills/add-content/SKILL.md) names the new files.
- **Rollback.** Revert the one pull request.
- **Estimate.** Up to six pull requests, four to eight hours. Low confidence.
- **Agents.** One scout (haiku, low) says which seams are pure. Then implementer (sonnet, medium) and verifier (haiku, low) for each cut.
- **Stop if.** A seam is not pure. Skip it; do not force it.
- **Workflow.** [r1-09-splits.md](2026-12-13-modernization-run/workflows/r1-09-splits.md)

#### R1.10 (CI guards)

- **Goal.** CI covers everything Run 1 built. Section 5 has the target tables.
- **Lane.** C, beside the other lanes from R1.1 onward.

| # | Pull request | Adds |
|---|---|---|
| K1 | `security.yml` | A secret scan, `npm audit --audit-level=high`, a licence allowlist check |
| K2 | Build guards in `ci.yml` | The size check, the dependency rules and a build-determinism check |
| K3 | Browser-test cleanup | One target after R1.4, and the Bird's-eye job after R1.8 |
| K4 | Site | `pages.yml` and `scripts/build-site.mjs` for the new layout. Still started by hand only. |

- **Acceptance criteria.**
  1. A planted fake secret in a test branch fails `security.yml`.
  2. Building twice in one job gives identical file hashes.
  3. `pages.yml` still has only `workflow_dispatch` under `on:`.
  4. Every workflow in section 5's Run 1 column exists with the triggers listed there.
- **Rollback.** Revert the one pull request.
- **Estimate.** Four pull requests, four to six hours. Low confidence.
- **Agents.** Implementer (sonnet, medium) and verifier (haiku, low).
- **Stop if.** A guard needs a paid GitHub feature or a secret.
- **Workflow.** [r1-10-ci-guards.md](2026-12-13-modernization-run/workflows/r1-10-ci-guards.md)

#### R1.11 (documents and release)

- **Goal.** The documents describe the repository as it now is, and the release is ready for the owner's yes.
- **Lane.** C.
- **Documents.** `AGENTS.md`, `README.md`, `CHANGELOG.md`, `docs/TESTING.md`, `docs/ROADMAP.md`, `docs/TRANSITION.md`, `docs/HISTORY.md`, `docs/SCHEMA.md`, `docs/RELEASING.md`, `docs/FIRST-PERSON.md`, `docs/BACKLOG.md`, `docs/learn/editor-structure/README.md`, `.claude/skills/add-content/SKILL.md`, `.claude/plab-ship.local.md` and `.github/pull_request_template.md`.
- **Rule during the run.** A pull request that removes a command also fixes the documents that name it. This stage is the full sweep, not the first fix.
- **Acceptance criteria.**
  1. A search for `legacy/`, `build-legacy`, `sync-core`, `dist-legacy` and `gridwalk.html` in every `.md` file finds only history, changelog and plan records. The allowed files are listed.
  2. `AGENTS.md` describes one app, and its "Rules that must hold" still has rules 1 to 6.
  3. `docs/TESTING.md` lists every proof in this plan with its command, and its test counts are re-measured.
  4. The release document `docs/releases/v<next>.md` exists, as section 7 describes.
  5. The session report exists.
  6. Every item of the Run 1 outcome list is checked off with its command output.
  7. The owner's release checklist lists the hand checks nothing automated covers. It includes opening Bird's-eye in a new tab in Safari.
- **Then stop.** The tag, the GitHub release and the site publish each need the owner's yes.
- **Estimate.** Two pull requests, three to four hours. Low confidence.
- **Agents.** Two writers (sonnet, medium). Two reference checkers (haiku, low) that test every path and command in the changed documents.
- **Workflow.** [r1-11-docs-release.md](2026-12-13-modernization-run/workflows/r1-11-docs-release.md)

### Run 2: accounts on the web

Run 2 is now [the accounts plan](2026-12-18-accounts.md#run-2-accounts-on-the-web). It is a separate effort with its own approval. Run 1 does not need it, and Run 1 ends in a release. Run 3 (desktop app) must work with no account, as D21 (desktop offline) requires, but its outlines do not yet allow that. Stage R3.6 (library import and desktop sign-in) skips only the sign-in pull request when accounts have not shipped. It still borrows the export bundle of the accounts plan, and the desktop adapter's outline assumes the storage rule of the web library. Finding V-11, under the starting state, makes stage R3.0 settle this before Run 3 starts.

**The order of the runs.** Section 4.0 still says "three runs", and its diagram still draws Run 2 between Run 1 and Run 3. That text is copied unchanged. The order no longer binds: Run 3 can follow Run 1 directly, and the accounts plan can run before it, after it or never.

### Run 3: desktop app

Run 3 also opens with a re-plan gate. Its shape depends on the trial in R1.2 and on what the owner saw on the Mac.

#### R3.0 (start line)

- **Goal.** Fix the choices that cannot change later.
- **Work.** Record OD-2 (shell choice), OD-3 (auto-update), OD-4 (signing budget), OD-10 (map file extension) and OD-11 (identifier and scheme). Re-read section 2.4 against the trial's report.
- **Stop if.** OD-2 or OD-11 has no answer.
- **Workflow.** [r3-00-start-line.md](2026-12-13-modernization-run/workflows/r3-00-start-line.md)

#### R3.1 (shell)

- **Goal.** A window that loads the built editor.
- **Acceptance criteria.** The app starts on the owner's Windows PC with no console error. The self-check passes with the recorded count. A content security policy allows only the app's own files, and Supabase when `accounts` is on.
- **Estimate.** Two pull requests, four to six hours. Low confidence.
- **Agents.** One designer (opus, high) for the shell's layout and permissions, and one checker (sonnet, medium) that tests the design against the shell's current documentation. Implementer (sonnet, medium) and verifier (haiku, low) for each pull request.
- **Workflow.** [r3-01-shell.md](2026-12-13-modernization-run/workflows/r3-01-shell.md)

#### R3.2 (desktop adapter)

- **Goal.** The desktop adapter passes the contract tests.
- **Acceptance criteria.** The suite from R1.7 passes inside the shell. Save writes a file through the native window, and Open reads it back byte for byte. A PNG export has the same pixels as on the web.
- **Estimate.** Three pull requests, six to ten hours. Low confidence.
- **Workflow.** [r3-02-desktop-adapter.md](2026-12-13-modernization-run/workflows/r3-02-desktop-adapter.md)

#### R3.3 (files and links)

- **Goal.** "Open with", one running copy, deep links, drag and drop.
- **Acceptance criteria.** Opening a map file from the system starts the app with that map. A second start hands its file to the first copy. A deep link reaches the running app.
- **Estimate.** Two pull requests, four to six hours. Low confidence.
- **Workflow.** [r3-03-files-links.md](2026-12-13-modernization-run/workflows/r3-03-files-links.md)

#### R3.4 (Bird's-eye window and Walk)

- **Goal.** Bird's-eye in a second window, and Walk with the pointer locked or its fallback.
- **Acceptance criteria.** With the network off, Bird's-eye opens and receives the map. Walk works on Windows by test and on the Mac by the owner's hand check.
- **Workflow.** [r3-04-windows-walk.md](2026-12-13-modernization-run/workflows/r3-04-windows-walk.md)

#### R3.5 (desktop CI)

- **Goal.** CI builds both apps.
- **Acceptance criteria.** `desktop.yml` produces a Windows installer and a Mac app as artifacts. The signing steps are skipped when the secrets are missing, and the job still passes. A smoke test starts the packaged app and reads the self-check.
- **Workflow.** [r3-05-desktop-ci.md](2026-12-13-modernization-run/workflows/r3-05-desktop-ci.md)

#### R3.6 (library import and desktop sign-in)

- **Goal.** Bring browser maps in. Sign in, if Run 2 has shipped.
- **Acceptance criteria.** The bundle from R2.7 imports to identical maps. Sign-in by email code works. Sign-in through the system browser returns by deep link. A challenger's failure stories for the redirect each have a test or a recorded hand check.
- **Agents.** Implementer (sonnet, medium) and verifier (haiku, low) for each pull request. One challenger (opus, high) on the redirect, and one checker for each story (sonnet, medium; at most five).
- **Workflow.** [r3-06-import-sign-in.md](2026-12-13-modernization-run/workflows/r3-06-import-sign-in.md)

#### R3.7 (documents and release)

- **Goal.** Preview builds, with honest install notes.
- **Acceptance criteria.** The install notes explain the unsigned-app warnings on both systems. The release document and the session report exist.
- **Then stop.** A release needs the owner's yes.
- **Workflow.** [r3-07-docs-release.md](2026-12-13-modernization-run/workflows/r3-07-docs-release.md)

## 4b. Orchestration

The [workflows folder](2026-12-13-modernization-run/workflows/README.md) has one outline per stage. Each outline gives the workflow's shape, each agent's brief, the gates and a budget. This section gives the rules they share.

**The shape of one pull request**

1. **Scout** (haiku, low), only when the stage needs fresh facts such as line numbers. Its output stays under 60 lines.
2. **Implement** (sonnet, medium), in a worktree when two lanes run. It returns the branch, the files changed and the proof output.
3. **Verify** (haiku, low for commands and hashes; sonnet, medium where judgment is needed). It re-runs every proof from a clean checkout.
4. **Gate.** Every proof passes, or the pull request does not open.
5. **Merge and report**, by the orchestrator.

**The shape of a design stage.** Design (opus, high), then Challenge (opus, high), then Check (sonnet or haiku) of each challenge against the code. Implementation starts only after the checks.

**Gates.** A failed gate stops the stage. The orchestrator retries once, one model tier up, with the failure described in the new brief. A second failure stops the stage and produces a report. No agent is re-run at the same tier.

**Briefs.** Every brief stands alone. It names the goal, the files, the acceptance criteria, the exact proof commands, what is already ruled out and what to return. No brief says "as discussed". The [workflows README](2026-12-13-modernization-run/workflows/README.md) has the template.

**Models.** Every agent call names its model. The orchestrator's own model is not inherited by default.

| Run | Agents, about | Opus agents | What the Opus agents do |
|---|---|---|---|
| Run 1 | 135 | 5 | Spike verdict; shared types; platform interface and its challenge; one reserve for the Bird's-eye re-tune |
| Run 2 | 71 | 6 | Database design and its challenge; sync design and its challenge; the redirect challenge; the deletion challenge |
| Run 3 | 39 | 2 | Shell design; the desktop redirect challenge |

Each count is the sum of that run's stage outlines, with every optional checker counted. The first slice of Run 1, stages R1.0 to R1.2, is 9 pull requests, 24 to 26 agents and 12 to 18 hours by the stage estimates. Run 1 pull requests carry the ids this plan gives them, such as G1 or BE2. Run 2 and Run 3 pull requests carry stage-based ids, such as 2.1a or 3.6b, which the outlines define. P, M or B followed by one digit always names a proof.

**The 25 percent target.** Frontier models (Opus and above) stay under 25 percent of subagent spend across the run. Agent counts do not prove that, because an Opus agent costs more than a Sonnet agent. The run measures spend with the session-report skill after R1.1, after R1.6 and at the end of each run. If the share is over 25 percent at a checkpoint, the next optional Opus review is done by Sonnet with one Opus spot check.

**Reporting against the forecast.** Every short report gives percent done, hours so far and new tokens so far, each beside its forecast. Before stage R1.6 (TypeScript), the largest stage, the orchestrator re-forecasts the rest of the run. If spend so far is above the high end of the forecast for the work done, the run stops and asks the owner.

**Problems found along the way.** The run follows the first two of the three rules the owner adopted on 2026-12-13, in [the art and content run plan](2026-12-12-art-content-run.md#problems-found-along-the-way). Ask whether a DM would notice. Give an unplanned fix one hour, then stop it and ask. The third rule, on when Opus reviews a pull request, is left out, and the owner should know that. Under it, almost every conversion would get an Opus review, because almost every conversion touches shared code. In this plan no Opus agent reviews an ordinary pull request. The proofs in [proofs.md](2026-12-13-modernization-run/proofs.md) check each one, and the table above names every Opus agent.

## 4c. Forecast, rebuilt from measurements on 2026-12-18

This section replaces the budget table of 2026-12-14. That table multiplied one average rate by a count of pull requests. This one is built from measured drivers. The evidence, the scripts and the data are indexed in the estimate evidence (`_local/research/2026-12-modernization-and-accounts/modernization/estimate/README.md`, on the owner's PC only).

### The forecast

| | Pull requests | Run time | New tokens | Cost at API prices | Share of one week's Claude plan allowance |
|---|---|---|---|---|---|
| The first slice, R1.0 to R1.2 | About 13, with the promotion | 16 to 26 hours | About 25 million (13 to 30) | About $180 ($100 to $420) | About 4 percent (2 to 9) |
| Run 1, all of it | About 60 | About 85 hours (65 to 130) | About 140 million (90 to 170) | About $1,100 ($600 to $2,100) | About 23 percent (12 to 43) |
| Run 3 (desktop app) | About 14 | 29 to 47 hours | About 29 million (15 to 40) | About $290 ($150 to $500) | About 6 percent (3 to 10) |

- **Run time** is hours with a session running. The waits for the owner come on top: the go or no-go stop, the taste stop in stage R1.8, and any merge the merge check asks about.
- **Cost at API prices is not a bill.** The owner's Claude plan is not charged by the token. The dollar figure is what the same tokens would cost through the API. It is the one measure that lets Opus, Sonnet and Haiku be added together.
- **The share of the weekly allowance** is the measure that can actually stop a run. The art and content run's Claude use was $2,138 at API prices, and the weekly meter stood at 44 percent when it closed. Other sessions shared that week. So one percent of the meter is worth at least $49, and the shares above are upper limits. This rests on one reading of the meter, and the meter may not weigh models the way API prices do. Confidence is low.
- **The pull request counts.** The first slice is 12 pull requests of work and the promotion. Run 1 is 58 by the stage tables, and the promotion and the two Dependabot pull requests bring it to about 60. For Run 3 the outlines list 12 pull requests, or 13 with desktop sign-in, before the documents and release pull requests of stage R3.7. GPT Astra's review of 2026-12-18 found that the earlier figure of 12 left those out. Run 3's tokens and dollars were raised in proportion. Its hours come from the stage estimates and did not change. The first slice was not priced again for the work that review added to G0, G2, G9 and the spike, so its range and its limits are unchanged.
- **Confidence.** Medium for the first slice. Low for the rest of Run 1, until the checkpoint after stage R1.1. Low for Run 3.

**Why the range for Run 1 is so wide.** The low and middle figures assume the cost rules below are kept. The high figure is what Run 1 costs at the rate the art and content run actually ran: $35 for each merged pull request. A run that needs many retries could pass it, and the checkpoints below are what would catch that. The checkpoint after stage R1.1 shows which end the run is on, after about ten pull requests.

### The drivers, as measured

| Driver | Measured value | Source |
|---|---|---|
| 1. A workflow with no Opus agent | Median $1.21, 16 minutes and 0.45 million new tokens. 80th percentile $2.31, 51 minutes and 1.04 million. | The dollars are from the 39 such workflows with no advisor call. The minutes and tokens are from all 52. |
| 2. A workflow with an Opus agent | Median $23, 67 minutes and 1.66 million new tokens. 80th percentile $35, 160 minutes and 2.68 million. | 60 workflows |
| 3. The advisor tool | $2.29 a call. Workflow agents made 200 calls, which cost $458, a fifth of the run. Without their Opus and advisor dollars, the Opus workflows cost $2.63 at the median. | The run's cost file |
| 4. The orchestrator | $434 for the run, which is $6.30 and 0.24 million new tokens for each merged pull request. Text re-read from the prompt cache is 43 percent of the dollars. | The run's cost file |
| 5. CI | A code pull request waits about 17 minutes for the browser jobs and needs 1.9 runs on average. | 605 workflow runs, section 5.3 |
| 6. Workflows for each merged pull request | 1.6 | 112 workflows, 69 merged pull requests |
| 7. Unplanned fixes | 10 percent of workflow dollars and 12 percent of workflow tokens | The run's token file |

All seven come from the art and content run of 2026-12-12 to 2026-12-15, read from its own cost and token files.

**What that run cost in all.** $2,390 at API prices for 69 merged pull requests in 76 hours: $2,138 for Claude and $252 for GPT Astra. It used 172 million new tokens, or 225 million with the advisor's. Opus and the advisor together were 76 percent of the dollars spent on agents.

**A correction to the budget of 2026-12-14.** That budget used 1.4 million new tokens for each merged pull request, measured part-way through the art and content run. The finished run used 2.2 million on the same basis, which is 1.6 times as much.

### How the Run 1 figure is built

| Part | Count | Each | Dollars | New tokens |
|---|---|---|---|---|
| Workflows with no Opus agent | About 81 | $2.30 and 1.04 million, the 80th percentile, because the files are large | About $190 | About 84 million |
| Workflows with an Opus agent | About 15: the 5 the plan names, and room for 10 retries one tier up | $20 and 1.66 million | About $300 | About 25 million |
| The orchestrator | 60 pull requests | $6.30 and 0.24 million | About $380 | About 14 million |
| Planned advisor calls | About 40 | $2.29 | About $90 | Not counted as new tokens |
| Unplanned fixes | 15 percent of the rows above | | About $140 | About 18 million |
| **Total** | | | **About $1,100** | **About 140 million** |

The count of 96 workflows is 60 pull requests times driver 6. The count of pull requests rose from 55 to 58, because G0, G8 and G9 are new. The tables round it to 60.

### Hours, by two methods

**Method 1: the stage estimates, scaled.** The estimate of 2026-12-14 is scaled where the code grew, and raised where a correction or an addition brings work.

| Stage | Pull requests | Hours, 2026-12-14 | Hours, today | Why it moved |
|---|---|---|---|---|
| R1.0 (start line) | 1 | 1 to 2 | 2 to 3 | It writes the eight corrections and the additions into the outlines |
| R1.1 (groundwork) | 7, now 10 | 7 to 10 | 11 to 17 | G3 edits 23 browser scripts, not 13. G0, G8 and G9 are new. |
| R1.2 (spike) | 1 | 4 to 6 | 3 to 6 | The trial below already did three of its ten criteria once |
| R1.3 (the flip) | 4 | 5 to 7 | 7 to 10 | F1 configures two tools and still plants its defects |
| R1.4 (core first) | 2 | 2 to 3 | 3 to 5 | X-1 and X-3: two tests and `gen-ab` must follow the move |
| R1.5 (peel sections) | 6 | 6 to 9 | 8 to 12 | The sections are 35 percent larger |
| R1.6 (TypeScript) | 12 | 12 to 20 | 16 to 27 | The same growth. This is the largest stage. |
| R1.7 (platform layer) | 5 | 8 to 12 | 8 to 12 | Unchanged |
| R1.8 (Bird's-eye) | 5 | 10 to 16 | 18 to 30 | The page doubled, and it gained a post-processing pass and shader patches |
| R1.9 (splits) | Up to 6 | 4 to 8 | 4 to 8 | Unchanged |
| R1.10 (CI guards) | 4 | 4 to 6 | 4 to 6 | Unchanged |
| R1.11 (documents and release) | 2 | 3 to 4 | 3 to 4 | Unchanged |
| **Sum** | About 60 | 66 to 103 | 87 to 140 | |
| With Bird's-eye and the CI guards in a second lane | | 52 to 81 | 65 to 104 | Stages R1.8 and R1.10 overlap the editor lane |

**Method 2: the drivers.** 81 workflows at 16 to 51 minutes, and 15 at 67 to 160 minutes. Each of 60 pull requests then waits for CI: 19 minutes if the CI split reaches its target, and 32 if it does not. That is 57 to 141 hours in one lane, before any overlap.

The high ends agree, at 140 and 141 hours. The low ends do not, at 87 and 57: method 2's low end assumes every workflow is as quick as the median workflow of the art and content run. The forecast's middle figure, 85 hours, is the midpoint of method 1 with two lanes. Its high figure stays at 130, because a stop can hold the second lane.

**What cannot be checked.** The stage estimates were never tested against an earlier run, because the art and content run's plan gave no estimates in hours. It did estimate size in bytes, and where both figures were recorded the work came out larger. The High textures were estimated at about 6 KB and measured 29 KB. Read the high figure as likely, not as a ceiling.

### What the trial showed

On 2026-12-18 one Sonnet agent tried three conversion steps in a throwaway copy of the repository. It made no branch and no pull request, and the copy was deleted afterwards. The agent ran for 52 minutes and made no advisor call. Its report, its patch and its timings are in the trial folder (`_local/research/2026-12-modernization-and-accounts/modernization/trial/report.md`, on the owner's PC only).

| Step | Result | Time |
|---|---|---|
| Vite builds the editor from the nine unchanged sections, joined by one small plugin (spike criterion S-B1) | Passed. The self-check gave 13 of 13. All but two browser scripts passed, and those two assert how a `file://` page behaves. 60 of 60 map frames and 60 of 60 first-person frames were byte-identical to today's build. | About 25 minutes |
| `04-render2d.js` becomes a real module (S-B2) | Passed with a two-line change to the file: 17 names imported, 1 exported. The load-order prediction held. The same checks passed. | About 20 minutes |
| `02-history.js` becomes TypeScript, types only (S-B5, in part) | Passed. The type checker accepted it with no suppression. A comparison of syntax trees found it identical to the original, and caught three planted changes. | About 8 minutes |

**What the trial changes in this plan**

- **The first conversion steps work on this code.** That raises my confidence in stage R1.3 (the flip) and in S1 (Render2D) from low to medium. Stage R1.4, S3 to S5 and stage R1.6 stay at low: the trial did not touch the core as modules, a section with two-way calls, or a large file's types. It is one agent on one night, so no range in the forecast was narrowed.
- **Pixel comparisons are not repeatable on the owner's PC with GPU drawing.** Two runs of today's build already differ. They are repeatable with the browser drawing in software, and so are the frame hashes. This is correction X-7.
- **Three browser checks assert how a `file://` page behaves.** They fail over HTTP by design. This is correction X-8.
- **The build does not report a missing import.** The trial removed one, the build passed, and the page failed at load. Proof M2 is therefore necessary, and spike criterion S-B7 stays a gate.
- **The type checker can list a file's free names in about five minutes**, when each file is checked as its own project. That is a third candidate for proof M2, beside Biome and oxlint.
- **The built editor is two files, 564 KB in all, against 957 KB today.** The saving comes from minification. A size budget near 600 KB fits.

**What the trial did not test.** A build on Linux, Firefox or WebKit. A section with many two-way calls, such as `07-ui.js`: Render2D calls only the core, so 20 minutes is a floor for an easy section. The desktop shell. Spike criteria S-B3 and S-B8 to S-B10. A real pull request with CI.

### The cost rules

These rules are what keeps Run 1 near $1,100. They are also in the rules of the run, in the workflows folder.

1. **The advisor tool.** Every brief ends with "Do not call the advisor tool." The exceptions are the agents the plan names as designer, challenger or judge, which may call it once.
2. **The orchestrator's advisor calls.** At most one at the start of a stage, one before a stop that asks the owner, and one before a stage is declared done.
3. **Opus agents.** Only the five that section 4b names for Run 1. A failed gate may add one Opus retry. No Opus agent reviews an ordinary pull request.
4. **Every agent call names its model and its effort.** The table below is the whole policy.
5. **Reports to the orchestrator stay short, and a session ends at three stops.** An agent's report is under 60 lines. The three stops are the go or no-go stop, the taste stop in stage R1.8 and the end of a run. The state file carries the run across each one, and prompt 2 or prompt 3 starts a fresh session. A merge that waits for the owner's yes does not end the session. Re-read text was 43 percent of the orchestrator's cost in the art and content run.

| Role | Model | Effort | Advisor |
|---|---|---|---|
| Orchestrator | Opus, the session's model | - | Rule 2 |
| Scout: paths, line numbers, counts | Haiku | Low | No |
| Implementer of a move, a conversion or a test | Sonnet | Medium | No |
| Verifier that re-runs commands and compares hashes | Haiku | Low | No |
| Verifier where judgment is needed | Sonnet | Medium | No |
| Reference checker of outlines | Sonnet, told to read each file whole | Medium | No |
| Designer, challenger or judge named in section 4b | Opus | High | One call |
| Retry after a failed gate | One tier above the agent that failed | The same | No |

### The 25 percent target is replaced for this run

Section 4b keeps Opus under 25 percent of the dollars spent on agents, and the owner's routing rule sets the same target. This forecast does not meet it. The owner confirmed on 2026-12-18 that the three measures below replace the share for this run only. The mechanical work is cheap: about $190 for 81 workflows. Five Opus agents at $20 each are then 34 percent of agent dollars before a single retry, and 15 are about 60 percent. A share cannot tell cheap mechanical work from wasteful Opus use.

So the run measures three things at each checkpoint, in place of the share:

- **The count of Opus agents.** No more than the five named, plus one for each failed gate.
- **Opus and advisor dollars for agents.** No more than $350 for Run 1.
- **Advisor calls by agents outside the named roles.** None.

**How each is measured.** The orchestrator counts the agents it launches, by model, as it launches them. It cannot see an agent's tokens, dollars or advisor calls while the agent runs. Those come from the session transcripts after each stage, through the scripts in `_local/research/2026-12-modernization-and-accounts/modernization/estimate/scripts/` on the owner's PC. Stage R1.0 confirms that those scripts read this run's transcripts. Until they do, the two measures that need them are reported as "unknown", never as zero, and the count of Opus agents is the one live measure.

A miss on any of the three is fixed in the briefs before the next stage starts. The consequence that section 4b attaches to the 25 percent share does not apply. The run still reports the share, so the owner can compare runs.

### Limits the orchestrator checks before each launch

A forecast does not stop a run. These limits do. Before it launches a workflow, the orchestrator checks them against what it can count. It stops and asks the owner before it passes one.

| Slice | Limit | What is counted |
|---|---|---|
| The first slice, R1.0 to R1.2 | 26 hours of run time | Hours with a session running, from the state file |
| The first slice | 30 workflow launches | The forecast is about 20 |
| The first slice | Two retries of any one pull request | A third needs the owner's yes |
| The first slice | $420 at API prices | Measured after each of the three stages, when the scripts can read it |
| After a go | The limits the go or no-go report proposes and the owner accepts | Finding V-10, under the starting state |

### Checkpoints

- **After R1.0 and after R1.2.** The same figures as after R1.1, without the re-forecast.
- **After R1.1.** Divide the stage's real dollars, tokens and hours by its merged pull requests. Report them beside this forecast, with the three measures above. Re-forecast the run in the state file.
- **At the go or no-go stop.** The report carries the re-forecast to the owner. If the first slice cost more than $420, the report says so in its first paragraph.
- **Before R1.6.** Re-forecast again. If spending so far is above the high figure for the work done, stop and ask the owner.
- **After R1.6 and at the end of each run.** The same report.

### What this forecast does not know

- Nobody has measured a conversion pull request in a real workflow. Stage R1.1 is the first measurement.
- The forecast assumes Claude agents do all the work. Sending well-specified jobs to GPT Astra would move cost to that plan and change the hours.
- The weekly allowance may run out mid-run even inside the forecast, if other sessions share the week.
- Runner minutes on GitHub are a separate cost. Section 5.3 says what to check.

### The first forecast, written 2026-12-14 and superseded

The forecast above replaces this one. It is kept because the stage outlines quote it.

**Budget.** These are rough, and all low confidence.

| Run | Pull requests | Wall-clock time | Tokens |
|---|---|---|---|
| The first slice of Run 1, R1.0 to R1.2 | 9 | 12 to 18 hours | About 13 million new tokens (6 to 25) |
| Run 1, all of it | About 55 | 55 to 100 hours | About 76 million (40 to 150) |
| Run 2 | About 20 | 20 to 70 hours | About 28 million (14 to 55) |
| Run 3 | About 12 | 12 to 47 hours; Mac builds are slow | About 17 million (8 to 33) |

Each range has two sources. The low end is the art run's pace, about one pull request an hour. The high end is the sum of the stage estimates in section 4: 66 to 103 hours for Run 1, and 45 to 70 for Run 2. Five of Run 3's stages carry no estimate in section 4, so its high end is the sum of the budget lines of its eight outlines: 29 to 47 hours. Two lanes working at once shorten Run 1 by 14 to 22 hours, the size of stages R1.8 and R1.10. The waits for the owner come on top of every figure.

The token figures come from the art and content run. On 2026-12-14 its progress page reported 58.2 million new tokens used by agents, and 42 of its pull requests had merged. That is about 1.4 million new tokens for each merged pull request. New tokens are input, cache writes and output. Text re-read from the prompt cache is not counted. Neither is the orchestrator's own use, which was 4.6 million there. Each figure in the table is this plan's count of pull requests times that rate, and each range runs from half of it to double. Confidence is low: nothing has measured a conversion pull request, which may cost more or less than an art pull request.

Three cautions come from that run. Unplanned fixes took 28 percent of its tokens. Opus agents took 43 percent, against the target of 25. Its own notes also record efforts at two to four times their estimates, which I did not re-measure. Read each high end above as optimistic.

Stage R1.1 is the calibration. After it, the orchestrator divides real tokens and hours by merged pull requests and re-forecasts the run in the state file. The go or no-go report after R1.2 carries that forecast to the owner.

## 5. CI before and after

### 5.1 Today (read from the workflow files at `66fbcdc`)

| Workflow | Triggers | Jobs | Runner | Cache |
|---|---|---|---|---|
| `ci.yml` | Push to `main`; every pull request | `build-and-test`: `npm ci`, the generated-core drift check, `npm run check` | `ubuntu-latest` | npm |
| `e2e.yml` | Pull requests, except those that change only `docs/**` or `**/*.md`; by hand | `e2e`, a matrix of chromium, firefox and webkit. Chromium runs `npm run e2e` with the screenshot comparison, then `npm run e2e:app`. Firefox and WebKit run behaviour checks only. Each uploads its screenshots for 14 days. | `ubuntu-latest` | npm |
| `pages.yml` | By hand only | `build` (`npm test`, `npm run build:site`), then `deploy` | `ubuntu-latest` | npm |

- **Required check.** Branch protection on `main` requires one check, `build-and-test`, and requires a pull request. I read this with `gh api` (high confidence). The solo-repo merge check also refuses a merge while any check is failing or running.
- **Not in CI today.** `npm run fp-ab`, every Bird's-eye check, any secret scan, any dependency audit.
- **Dependabot.** Weekly, for npm and for GitHub Actions.

### 5.2 After

| Workflow | Triggers | Jobs | Runner | Cache | Arrives |
|---|---|---|---|---|---|
| `ci.yml` | Push to `main`; every pull request | `build-and-test`: type check, unit tests, build, bundle-size check, dependency rules, import completeness, and a second build compared hash by hash | `ubuntu-latest` | npm | R1.3, R1.10 |
| `e2e.yml` | Pull requests except documents-only; by hand | `e2e` matrix. Chromium: editor tests over HTTP with the screenshot comparison, `fp-ab`, the Bird's-eye tests, the site smoke test. Firefox and WebKit: behaviour checks and the platform contract tests. | `ubuntu-latest` | npm; Playwright browsers keyed by version | R1.1, R1.3, R1.8 |
| `security.yml` | Every pull request; push to `main`; weekly | Secret scan; `npm audit --audit-level=high`; licence allowlist; `cargo audit` in Run 3 | `ubuntu-latest` | npm | R1.10 |
| `backend.yml` | Pull requests that touch `supabase/**` or `src/cloud/**`; by hand | Start local Supabase; reset; lint; database tests; generated-types drift; sign-in by email code against the local mail catcher | `ubuntu-latest` | npm; the CLI's images | R2.2 |
| `supabase-deploy.yml` | By hand only, behind a protected environment | A dry run, then the migration push | `ubuntu-latest` | - | R2.2 |
| `desktop.yml` | Push to `main` that touches `src-tauri/**` or `src/platform/**`; by hand | Matrix of `windows-latest` and `macos-latest`: build unsigned, sign only if the secrets exist, smoke-test the packaged app, upload artifacts | Windows and macOS | npm; Rust build cache | R3.5 |
| `release-desktop.yml` | By hand only | Build, sign if possible, attach to a draft release | Windows and macOS | The same | R3.5 |
| `pages.yml` | By hand only. Unchanged. | Build the new layout and deploy | `ubuntu-latest` | npm | R1.10 |

**What runs when**

| On every pull request | On `main` | By hand |
|---|---|---|
| `ci.yml`, `e2e.yml` (unless documents-only), `security.yml`, `backend.yml` when its paths change | `ci.yml`, `security.yml`, `desktop.yml` when its paths change | `pages.yml`, `supabase-deploy.yml`, `release-desktop.yml`, and any of the others |

**Notes that constrain the work**

- The job id `build-and-test` stays. Branch protection names it. Adding a second required check is a settings change, and it is the owner's.
- `desktop.yml` does not run on every pull request. A macOS minute costs about ten times a Linux minute (medium confidence).
- Browser tests keep using Playwright's own Chromium, installed as today with `npx playwright install --with-deps --no-shell chromium`. No script starts installed Microsoft Edge.
- The desktop smoke test attaches to the app's own web view. On Windows that web view is WebView2. It must not launch the Edge browser, on CI or on the owner's PC.
- The build-determinism check compares two builds on one runner. Whether a Windows build equals a Linux build is measured in the spike and recorded; nothing depends on it.
- `backend.yml` uses the well-known local test keys. It needs no secret.
- Dependabot gains the `cargo` ecosystem in Run 3.

### 5.3 CI as measured on 2026-12-18, and what the run does about it

Sections 5.1 and 5.2 describe the workflows. This section adds what the run history shows. I read all 605 workflow runs from 2026-12-07 to 2026-12-16 with `gh run list`, and the jobs of every failed run and of the last 30 successful runs with `gh run view`. Confidence is high for the counts and times. The scripts are `ci_stats.py` and `ci_jobs.py`, described in the estimate evidence (`_local/research/2026-12-modernization-and-accounts/modernization/estimate/README.md`, on the owner's PC only).

**What the history shows**

| Fact | Value |
|---|---|
| `CI` workflow (`build-and-test`) | 384 runs, 384 passed. The median run takes 0.9 minutes. |
| `Browser tests` workflow | 196 runs: 133 passed, 44 failed, 19 were cancelled by a newer push. |
| First browser run on a branch | It failed on 27 of 94 branches (29 percent). A branch needed 1.9 runs on average, and 7 at most. |
| How a failure ended | All 44 failed runs were followed by a pass on a new commit. A rerun in place leaves no record in this data, so flakes that passed on a rerun are not counted. |
| Which job failed, since the three-browser matrix began | Chromium 10 times, Firefox 5, WebKit 5. |
| Chromium job, successful runs | Median 14.5 minutes, 17.6 at the 80th percentile, 19.7 at most. |
| WebKit job | Median 16.1 minutes, 17.6 at the 80th percentile, 20.1 at most. Its editor step reached 19.2 minutes against a 20-minute limit. |
| Firefox job | Median 9.6 minutes. |
| Installing a browser | 0.3 to 0.6 minutes. `npm ci` takes 0.1 minutes with the cache. |
| Runner minutes | About 40 for each full browser run, across the three jobs. |
| Branch protection | One required check, `build-and-test`. A pull request is required, and the rule binds administrators too. Branches need not be up to date with `main`. |
| Open pull requests today | #150, a Dependabot update of three npm packages, and #170, six visual experiments for the backlog. |

**What follows from it**

1. **The browser jobs are already at their time limit.** The plan adds `fp-ab`, the Bird's-eye tests and the in-page fingerprints to the Chromium job. That job would then pass 20 minutes, and a timeout counts as a failure. The merge check asks the owner on any failed job, so a timeout stops a lane.
2. **CI waiting is a large part of the run's time.** A code pull request waits about 17 minutes for the browser jobs, and needs 1.9 runs on average. For the 29 pull requests of the editor lane that is 8 hours of waiting if every run passes first time, and about 16 at the measured rate.
3. **Caching the browsers would save under a minute a run.** The cache entry "Playwright browsers keyed by version" in section 5.2 is withdrawn. The `backend.yml` and `supabase-deploy.yml` rows of that table now belong to the accounts plan.
4. **Two green pull requests can break `main` together.** Branch protection does not require a branch to be up to date, and the browser tests do not run on `main`.

**Changes to the stages**

| Id | Stage | Change | Why |
|---|---|---|---|
| CI-1 | R1.1 (groundwork), first, as pull request G0 | Split the Chromium and WebKit jobs into two or three shards each. A last job gathers the screenshots, runs the comparison and uploads the artifact under the same name, `e2e-screenshots`. Target: no job over 10 minutes at the 80th percentile. | Fact 1 and fact 2. `scripts/fetch-screenshots.mjs` downloads that artifact by name. |
| CI-2 | R1.1, in pull request G4 | `fp-ab` gets its own job, not a step in the Chromium job. It checks out with full history. | The frozen baseline is an older commit, and the default checkout fetches one commit. |
| CI-3 | R1.0 (start line), then G0 | Stage R1.0 merges or closes #150. Pull request G0 sets Dependabot's npm limit to zero in `dependabot.yml`, which sets no limit today. That is before G8, the first pull request that edits `package.json`. One pull request removes the line again: after T11 (types complete) has merged, or at once if the owner answers "no" at the stop. | One pull request at a time may change `package.json`, and F4 removes the React packages. |
| CI-4 | Every stage end, and before each release | Start the browser tests on `main` by hand: `gh workflow run e2e.yml --ref main`. A failure stops the run. | Fact 4. |
| CI-5 | R1.10 (CI guards), in pull request K2 | Add `npm run build:site` to `build-and-test`, without the deploy. | The site build runs today only when the owner publishes, so it can rot unseen. |

The promotion carries each of these to the outline of its stage, through the amendments file. The table "Additions to the outlines", under the starting state, lists them with the tooling changes of section 5b.

**Rules the orchestrator follows**

- **One rerun, then it is real.** When a browser job fails, rerun the failed jobs once with `gh run rerun <run id> --failed`. If the job passes, record a flake in the state file, with the script that failed. If it fails again, it is a failure under the stop rules of section 4.1. A script that flakes twice in the run gets its own small fix, under the one-hour rule.
- **The required check keeps its name.** `build-and-test` stays as it is. The shard jobs are not required checks, so their names can change without a settings change.
- **Reference screenshots come from Linux CI only.** A conversion pull request never refreshes one. The two planned exceptions are in the outcome list.
- **No conversion pull request skips the WebKit and Firefox jobs.** Module loading is where browsers differ, so stages R1.3 to R1.5 need all three.

**What only the owner can check**

- **Runner minutes.** I could not read the organization's billing: the request needs a permission this session does not have. By my count the browser tests used roughly 6,000 to 7,500 runner minutes in those ten days. Run 1 would use about 4,000 to 5,000 more. Look at the organization's billing page, under Actions, before the run starts. If the month's included minutes are short, the cheapest cut is to run Firefox and WebKit only on pull requests that change `src/`.
- **A faster runner.** A larger GitHub runner costs money by the minute. Sharding comes first, because it is free.

## 5b. Tooling and packages: what the run includes, and what it makes room for

Added on 2026-12-18, after the owner asked whether the run should include more packages for development, testing or rendering. The evidence for every row is in packages-raw.md (`_local/research/2026-12-modernization-and-accounts/modernization/research/packages-raw.md`, on the owner's PC only). A Sonnet agent read each package's own documentation and registry entry on 2026-12-18. No tool was run against this repository, so every "works" below is medium confidence until the spike in stage R1.2 tries it.

**The answer.** The run includes a small set of tools that only check. It makes room for everything that changes what the DM sees, and it includes none of that. The reason is the run's own proof method: a conversion is proven safe by showing that nothing else changed. A package that rewrites source text or changes a pixel would break that proof for every file it touches.

### The four bins

| Bin | Rule | When |
|---|---|---|
| 1, in the run | The tool only checks. It rewrites no source file and changes no pixel. | Stages R1.1 to R1.10 |
| 2, right after the conversions | The tool rewrites source text or changes how tests run. | One pull request or a short series after T11 (types complete), before stage R1.11 or as the first work after the release |
| 3, a named slot after Run 1 | The package changes what the DM sees or how the editor behaves. | After the Run 1 release, each as its own approved effort |
| 0, not adopted | It does not fit this project. | Never, unless the facts change |

### Bin 1: in the run

| Tool | What it does here | Stage | Size | Licence |
|---|---|---|---|---|
| TypeScript 7.1 | A version bump from 7.0.2, in its own pull request. Version 7.0 has no stable compiler interface, and dependency-cruiser needs 7.1 or later. | R1.1, pull request G8 | Small | Apache-2.0 |
| dependency-cruiser | Replaces the hand-written `check:deps` for proof P7: forbidden imports and no new cycle. | Tried in R1.2 (S-B12), used from F1 | Medium | MIT |
| Biome, lint only | Replaces the hand-written `check:imports` for proof M2, through its `noUndeclaredVariables` rule. It also enforces platform rule 11 through restricted globals, if the spike confirms that rule exists. | Tried in R1.2 (S-B11), used from F1 | Small | MIT or Apache-2.0 |
| knip | Reports unused files, exports and dependencies. It proves outcome 4 of Run 1: no React, Pixi or zustand is left. Advisory until R1.10, then a check. | F1, then K2 | Small | ISC |
| `@vitest/coverage-v8` | Reports which lines the unit tests run. Pull request G9 uses it to find the paths no test covers. No threshold is set. | R1.1, pull request G9 | Small | MIT |
| fast-check, already installed | More property tests: `migrate()`, `canonical()` and undo and redo. Today only the share-link test uses it. | R1.1, pull request G9 | Small each | MIT |
| A bundle visualizer | A one-off picture of the built bundle, run by hand. Its output is written outside `dist/`. | R1.3, on demand | Small | MIT |

Three conditions apply to this bin.

- **The `History` trap.** `History` is the name of an editor section and also of a browser global. Biome must be given an explicit list of allowed globals, with no browser environment turned on, and `History` must not be on the list. A planted missing import of `History` must fail the check. That test is spike criterion S-B7.
- **Biome or oxlint, not both.** oxlint is the alternative, and it is the one linter with a stated route to type-aware rules on TypeScript 7. Its `no-undef` and `no-restricted-globals` rules were not verified. The spike in stage R1.2 runs both and picks one. That is new criterion S-B11.
- **A tool that fails its trial is not used.** If neither linter catches the planted import, or dependency-cruiser cannot read the trial build, F1 writes that check by hand, as the plan first said. The run loses nothing but the saving.
- **Three proofs stay hand-written.** M1 (move proof), M3 (types-only proof) and `fp-ab` have no ready-made equivalent. M3 is built from a parser that is already installed.

### Bin 2: right after the conversions

| Tool | What it does | Why not earlier | Size |
|---|---|---|---|
| A formatter (Biome's, or Prettier) | Formats every source file once, then on every change. | It rewrites every file. During the conversions that would hide a real change inside a large diff, and M1 compares text. | One large pull request |
| `@playwright/test` | The Playwright test runner replaces the 23 hand-rolled browser scripts and the screenshot comparison. It brings parallel workers, retries and a built-in web server. | It changes how the reference screenshots are compared, and those are proof P3 for every conversion. | Large: a staged series |
| Vitest browser mode | Unit tests and pixel checks of single drawing functions in a real browser. | It needs importable modules, which exist only after stage R1.5. | Medium |

The `AGENTS.md` rule "do not add a formatter or linter that rewrites `legacy/`" ends when `legacy/` is gone. A formatter then needs one new rule: it runs in CI as a check, and never rewrites inside a pull request that does something else.

### Bin 3: named slots after Run 1

The run does not build these. It keeps each one possible, and the table says how.

| Package or technique | What the DM would gain | What the run does now to keep it possible |
|---|---|---|
| three.js add-ons for Bird's-eye | Better lighting, outlines and effects. [The add-ons report](../research/2026-12-13-threejs-addons.md) ranks them. | Stage R1.8 moves Bird's-eye onto the current npm three.js, which the add-ons need. D22 already makes this the follow-on. |
| First person in a Web Worker | Smoother Walk on slow computers, because drawing leaves the main thread. | The raycaster's `render()` and its helpers stay in one module, import nothing from the editor, UI or file sections, and touch no `document` or `window`. A lint rule enforces it. The five seams are listed in the evidence file. |
| Offline install from the browser (`vite-plugin-pwa`) | The website installs like an app and works offline. It overlaps the desktop app of Run 3. | Nothing. It is added after the release, and it must not serve an old bundle to the browser tests. |
| IndexedDB storage (`idb-keyval`) | Room for many saved maps. `localStorage` holds about 5 MB. | Stage R1.7 puts storage behind the platform layer, so the store can change in one file. The accounts plan's local library decides this. |
| A runtime validator (valibot or zod) | Clearer errors for a damaged map file or share link. | Nothing. `migrate()` and `canonical()` stay as they are. The accounts plan decides it at its trust boundary. |
| Accessibility checks (`@axe-core/playwright`) | A list of keyboard and screen-reader problems. | Nothing. Its licence is MPL-2.0, which is not on the allowed list, so adding it needs the owner's yes. |

### Bin 0: not adopted

| Tool | Why |
|---|---|
| ESLint with typescript-eslint | It does not support TypeScript 7. Its supported range ends below 6.1, read from the npm registry on 2026-12-18. |
| madge | dependency-cruiser covers it. |
| size-limit | The size check is a dozen lines of script. |
| A WebGL or WebGPU first person | It cannot draw the same pixels as Normal detail, and that identity is a project rule. It could only ever be an extra detail level. |
| Floating UI | No positioning bug is recorded. Low confidence: nobody read how the menus are positioned. |

### What this adds to the forecast

Bin 1 adds two pull requests to Run 1, G8 and G9, and two spike criteria. It removes most of the work of two hand-written checks in F1. The forecast in section 4c counts both pull requests. Bins 2 and 3 are outside Run 1 and are not in its forecast.

## 6. Decisions and costs

Each decision gives the options in plain words, my recommendation, what it costs and when the answer is needed. Three are needed during Run 1, all at the go or no-go stop after stage R1.2: OD-19 (go or no-go), OD-12 (one-file copy) and OD-18 (content pause). OD-16 (the editor's address) is best answered before Run 1 is released, and must be answered before Run 2 starts.

### Decisions

**Where the account decisions went.** OD-5 (email provider), OD-6 (free-tier ceiling), OD-13 (second taste stop), OD-14 (turning the switches on), OD-15 (custom sign-in domain) and OD-17 (email code or link) are in [the accounts plan](2026-12-18-accounts.md#open-decisions-carried-from-the-plan). OD-16 (the editor's address) is in both plans, because it is cheapest to answer before Run 1 is released. The decision numbers are unchanged, so the numbers below have gaps.

**A note on OD-12 (one-file copy).** The "keep" option below is not yet specified. It has no build, no proofs and no rule for when the copy would end. If you choose it, the run first writes an amendment that names all three and its cost, and waits for your approval. Finding V-9, under the starting state, records this.

**OD-1 (run shape). One run, or three with a release after each?**
- With one run: everything lands at once. A problem found late holds up everything.
- With three runs: the modernized web editor is released first. Accounts follow. The desktop app follows that. You can stop or re-plan between runs.
- With the order swapped: the desktop app comes second and accounts third, as the brief first had it.
- **Recommendation: three runs, in the order web, accounts, desktop.** It follows your "web first". Swapping the last two is cheap, because both sit on the platform layer.
- Cost: two extra release steps for you. Needed by: the end of Run 1.

**OD-2 (shell choice). Tauri or Electron?**
- With Tauri: a download of about 10 MB. The Mac app uses the Safari engine, so Mac behaviour needs your eyes.
- With Electron: a download of about 100 MB. Both systems behave like Chrome.
- **Recommendation: Tauri, if Walk locks the pointer on your Mac in the Run 1 trial. Otherwise Electron.**
- Cost: about five minutes of your time on the Mac. Needed by: the start of Run 3.

**OD-3 (auto-update). Should the desktop app update itself?**
- Without: a person downloads a new version by hand. The app can show "a new version is available".
- With: the app updates itself. That needs an update key kept secret, and update files on a public address. The repository's own release files will not do while it is private.
- **Recommendation: without, for the first desktop release.**
- Cost: none now. Needed by: the start of Run 3.

**OD-4 (signing budget). Pay to remove the "unknown developer" warnings?**
- Unsigned: Windows shows a SmartScreen warning. The Mac refuses to open the app until the person allows it in System Settings.
- Mac signing: the Apple Developer Program, $99 a year, and a Mac or a macOS CI runner to sign on.
- Windows signing: a certificate from a reseller, roughly $220 to $600 a year (low confidence); or Microsoft's Artifact Signing, open to individuals in the US and Canada, at a price I could not verify; or SignPath Foundation, free for open-source projects, which a private repository probably cannot use.
- **Recommendation: unsigned while only you use it. Buy the Apple membership before offering the app to anyone else. Decide Windows signing after that.**
- Needed by: before the desktop app is offered to others. Not needed to build it.

**OD-7 (name check). Is "Five Foot Step" safe to sell under?**
- I did not check trademarks, app-store names or domains. That is work for you or a professional.
- One thing to raise with them: "5-foot step" is a rules term in some tabletop games.
- **Recommendation: do a search before any store listing or paid release.**
- Needed by: before OD-8 is acted on.

**OD-8 (paid or free). Undecided, and the run builds nothing that depends on it.**

| Option | What it would need, none of it built here |
|---|---|
| Free everywhere | Nothing more |
| A one-time price for the desktop app | A seller of record or a store listing, a refund policy, OD-7 and OD-9 answered |
| Pay what you want | A storefront page that hosts the download |
| A subscription for cloud features | Payments, plan limits in the database, legal terms, support |

**OD-9 (AGPL and selling). A question for a lawyer, not for me.**
- The repository is licensed AGPL-3.0-or-later. Whether and how you may sell a desktop app built from it depends on facts a lawyer should weigh.
- Facts to bring: who holds the copyright in every file; the licences of every dependency; whether a store's terms fit the licence; what you owe a buyer who asks for the source.
- I give no legal advice here. Needed by: before OD-8 is acted on.

**OD-10 (map file extension). Keep `.json`, or add a new extension?**
- With `.json`: the app appears under "Open with" for every JSON file. Double-click opens whatever your system already uses for JSON.
- With a new extension: double-click opens the app. Old `.battlemap.json` files still open through the app's Open window.
- **Recommendation: keep `.json` for the first release.**
- Needed by: stage R3.3 (files and links).

**OD-11 (identifier and scheme). Two names that cannot change later.**
- The app's identifier, for example `com.prisantlabs.fivefootstep`, and its link scheme, for example `fivefootstep://`.
- Changing the identifier later hides a person's saved preferences and maps from the app.
- **Recommendation: the two examples above.** Needed by: the start of Run 3.

**OD-12 (one-file copy). Keep a way to build the editor as one file?**
- Today the one file also feeds a copy that runs inside Claude as an artifact.
- Without: that copy can no longer be rebuilt after stage R1.3. The existing copy keeps working.
- With: one more build output to maintain, through a Vite plugin (MIT licence, medium confidence).
- **Recommendation: without.** Your decision of 2026-12-13 already drops the one-file goal. I ask only because this one side effect was not named.
- Needed by: stage R1.3 (the flip).

**OD-16 (the editor's address). Where does the editor live before anyone signs in?**
- Two facts about the live site, both measured on 2026-12-13. It answers on `http://` without sending the browser to `https://`. It shares its host name, `projects.prisantlabs.com`, with five other prisant-labs project sites.
- Why they matter: a sign-in begun on `http://` cannot finish. A sign-in session also sits in browser storage that every page on the same host name can read.
- Option A: give the editor its own address, such as a subdomain of `prisantlabs.com`, with HTTPS enforced. It stays on GitHub Pages and needs one DNS record. Autosaved maps and preferences in people's browsers stay behind at the old address. Saved files are not affected. Old links need a redirect.
- Option B: stay at the shared address and enforce HTTPS. Your own other sites on that host name could then read a session if one of them had a flaw.
- Option C: change nothing. Sign-in then fails for anyone who arrives on `http://`.
- **Recommendation: option A, decided before Run 1 is released.** The address then moves once, before any account exists. Confidence: medium.
- Not checked: how GitHub redirects the old address once a project site has its own domain, and where the HTTPS setting lives for a site under the organization's domain.
- Cost: no money, and about 15 minutes of your time. Needed by: stage R2.0 at the latest.

**OD-18 (content pause). Will art and content work wait while the editor's files move?**
- There are two windows. In the first slice, R1.0 to R1.2, no pause is needed: nothing is frozen, and a content pull request costs at most a rebase.
- From a go until the conversions of stage R1.6 are merged, the proofs compare every moved file with one frozen commit. A content pull request in that window changes the files under the proof.
- With a pause: no art or content pull request merges in that window. By the stage estimates the window is 25 to 39 hours of run time. The wait for your yes on C1 (core first) comes on top, because it stops the editor lane.
- Without a pause: each content pull request forces a new frozen baseline and a re-proof of the open work. I estimate one extra pull request each time.
- **Recommendation: pause.** Another session merged pull requests into this repository while this plan was written, so the pause has to be agreed out loud.
- Needed by: the go, after stage R1.2.

**OD-19 (go or no-go). After the spike, does Run 1 continue?**
- You decided on 2026-12-14 that the run stops after stage R1.2 (spike) and asks you this, with measured costs in hand.
- Go: all of Run 1.
- A smaller cut: the report prices at least one. A short amendment to this plan follows your choice.
- No: the repository stays as the first slice left it, with better tests and nothing to undo.
- **Recommendation: none yet.** It depends on the measured cost, and on how firm accounts and the desktop app are as goals.
- Needed by: the stop. Nothing past stage R1.2 starts without it.

### Costs

| Item | Cost | Needed when | Verified? |
|---|---|---|---|
| GitHub Pages hosting | Nothing more than today | Always | High: unchanged |
| Supabase free plan | $0; two projects; pauses after a week idle | Run 2 | Medium: Context7 |
| Supabase Pro plan | $25 a month | At OD-14 | Medium: Context7 |
| Supabase custom domain | $10 a month | Optional | Medium: Context7 |
| Email provider | $0 at this scale | Run 2 | **Low: not verified** |
| Google and Discord sign-in apps | $0 | Run 2 | Low: not checked this session |
| Apple Developer Program | $99 a year | Before sharing the Mac app | Medium: research agent |
| Windows certificate from a reseller | About $220 to $600 a year | Optional | **Low: reseller pages** |
| Microsoft Artifact Signing | Unknown | Optional | **Not verified** |
| Microsoft Store fee | Unknown | Only for a store listing | **Not found** |
| GitHub Actions minutes | The Team plan's included minutes; macOS at about ten times the Linux rate | Run 3 most of all | Medium for the rates; **the included amount is not verified** |
| Container runtime | $0; Podman is installed | Run 2 | High: `podman --version` |
| The editor's own address, if OD-16 is answered with a move | $0 for GitHub Pages; one DNS record on a domain you already hold | Before Run 2 | Medium: not checked with the DNS host |
| A lawyer's time for OD-9 and the privacy texts | Unknown | Before selling or opening accounts to the public | Not estimated |

## 7. Tracking and reporting

### Draft issues

Nothing is created until the owner approves the plan. The drafts are in [issues/](2026-12-13-modernization-run/issues/tracking.md).

- One tracking issue for the whole plan, with a checklist per run.
- One sub-issue per stage: 12 for Run 1, 9 for Run 2, 8 for Run 3. Stage R1.0 creates only those the owner's approval covers.
- New backlog rows, with where each goes in the order, in [backlog-rows.md](2026-12-13-modernization-run/backlog-rows.md). The same file lists the changes to the four Phase 2 issues and map sharing.
- The drafts use labels the repository already has, plus one new label, `run: modernization-2026-12`, which stage R1.0 creates.

### Reporting commitments

These are written into [state.md](2026-12-13-modernization-run/state.md). The live copy lives in `_local/runs/<date>-modernization/state.md`, so it survives a context reset and is never committed.

1. **A short report in a fixed shape** at every workflow finish, every merge and every lane stop. The shape is in the state file. It names the stage, the pull request, each proof's result, the undo point, what is next, what is blocked and what waits for the owner.
2. **A progress page**, `_local/release-notes/modernization-progress.html`, rebuilt at the end of each stage. It shows before and after pictures where anything is visible, and a plain list of what changed for the DM. In Run 1 that list is short by design.
3. **A release document** per run, `docs/releases/v<version>.md`. It has two halves: what the DM gains, and what the codebase gains. It marks which claims were checked by a person.
4. **A session report** per run: `_local/runs/<date>-modernization/run-report.md`, written as the run goes, plus the session-report skill's page with tokens, agents by model and the frontier share.
5. **A merge list** in each run's final message: every merge, with its pull request and its undo tag, as the solo-repo rule requires.
6. **The go or no-go report**, once, at the stop after stage R1.2: `_local/runs/<date>-modernization/go-no-go.html`. It holds these things, in plain words:
   - what each merged pull request cost in tokens and hours;
   - a new forecast for every remaining stage, made from those figures;
   - the spike's result for each criterion, and the Mac result if it has arrived;
   - a table of which remaining stage serves accounts, which serves the desktop app, and which stands alone;
   - a price for all of Run 1, for at least one smaller cut, and for stopping;
   - the two questions a go also needs: OD-12 (one-file copy) and OD-18 (content pause).

### Taste stops

- **Run 1, the one the brief names: Bird's-eye after the three.js upgrade.** It is a prototype round, built the way the project's design reviews are built: a numbered HTML page in `_local/designs/`, pictures drawn by the real renderer, before beside after, and room for the owner's notes. The page carries `<meta name="doc-kind" content="decision-walkthrough">`.
- **Run 2, proposed as OD-13: the account screens.**
- **Run 3: none planned.** The owner's Mac check in R3.4 is a function check, not a taste check.

## 8. Risks and unknowns

| # | Risk | Likelihood | What it would cost | How the plan handles it |
|---|---|---|---|---|
| 1 | A module loads in the wrong order and a name is used before it exists. | Low: measured | The editor fails to start | The measurement is a test from R1.1. The spike tries it for real. A fallback of `init` functions is named. |
| 2 | A moved file misses an import that only a rare path uses. | Medium without a guard | A crash on a path no test runs | M2 (import completeness) on every module; the icon and sprite sweep from R1.1. |
| 3 | The Vite build draws something differently from the `cat` build. | Low | A visible change | During R1.3 one CI job compares the two builds' screenshots with each other at zero tolerance. A browser test computes the generator fingerprints inside the built page. |
| 4 | The built page's styles are rewritten by the build. | Medium | Layout shifts | Spike criterion S-B4; the 16 screenshots. |
| 5 | TypeScript conversion changes behaviour by accident. | Low with the guard | A subtle bug | M3 (types-only proof) compares syntax trees. A conversion that edits code cannot pass. |
| 6 | TypeScript 7 behaves differently from what the proofs assume. | Medium | Rework of M3 | Spike criterion S-B5 tests the exact tool versions first. |
| 7 | Bird's-eye looks different after the upgrade and cannot be tuned back. | Medium | A look the owner has to accept or reject | The taste stop. The r128 build stays available under its alias until the owner answers. |
| 8 | The Bird's-eye shadow override no longer works in current three.js. | Medium | Slower shadows, or a rewrite | Measured in BE2 before it is relied on; a draw-call limit in CI. |
| 9 | Walk cannot lock the pointer in the Mac's web view. | Unknown | The shell choice flips to Electron | The Run 1 trial builds a Mac app for the owner to try. |
| 10 | A reference screenshot changes for a reason nobody understands. | Low | A stopped lane | The stop rule. References are never refreshed to hide a difference. |
| 11 | Two lanes edit `package.json` at once. | Medium | A broken lockfile | One open pull request at a time may touch it. The lockfile is regenerated, never merged by hand. |
| 16 | The art and content run changes the ground before this run starts. | High | Stale numbers | R1.0 re-measures everything and stops if the load-order result changed. |
| 17 | Content work lands during the conversion and moves first-person frames. | Medium | A false alarm from `fp-ab` | OD-18 (content pause) asks the owner for a pause from the go until R1.6's conversions are merged. Otherwise the baseline moves in its own pull request each time. |
| 18 | The merge check asks the owner, and work waits. | Certain, five times in Run 1 | Waiting. One of the five, C1, stops the editor lane. | Section 4.1 lists the five with what each holds up. Four hold up nothing. A waiting pull request does not hold the `package.json` slot. |
| 19 | The frontier share of spend passes 25 percent. | Medium | Cost | Measured at three checkpoints, with a named response. |
| 20 | A dependency's licence does not fit the AGPL. | Low | A swapped dependency | The licence allowlist in `security.yml`; the stop rule. |
| 24 | A proof passes while the thing it guards is broken. | Medium before the review fixes | False confidence | G7 turns printed verdicts into checks. The sha256 rule compares with the merge base. Allow-files are frozen after F1. |
| 25 | The platform layer turns a synchronous browser call into an asynchronous one. | Medium | A lost full-disk notice, or a blocked pop-up in Safari | Rules 5 and 6 of section 2.2, two contract tests and one hand check in Safari. |
| 26 | The run rests for a long time before it starts, or at the stop, and the plan's paths and counts go stale. | High | A brief that names a file that is gone | Stage R1.0 and the go each re-measure the starting table and run a reference check of the outlines about to be used. The load-order gate stops the run if the editor's structure changed. |

Risks 12 to 15 and 21 to 23 concern accounts. They are in [the accounts plan](2026-12-18-accounts.md#risks).

### What I could not verify

- **Whether the Mac's web view locks the pointer for Walk.** One bug report says no. Nothing in this session tested it.
- **Module scripts on `file://`.** Secondary sources say all three browser engines block them. The plan does not depend on it, because the tests move to HTTP either way.
- **Whether a Windows build and a Linux build are byte-identical.** No documentation promises it. The spike measures it.
- **The licences of Tauri, Electron, gitleaks and the one-file Vite plugin.** They are stated from memory or secondary sources, not from each project's own licence file.
- **Every price marked low or not verified in section 6.**
- **The included Actions minutes on the Team plan, and a reported change to Actions billing.**
- **What the art and content run will have shipped in Bird's-eye by the time it closes.**
- **Token cost per pull request.** I have no measurement for implementing agents. R1.1 provides one.
- **Anything a person with a real mouse and graphics card would notice.** As AGENTS.md says, nothing in this project has been tried that way yet, and this plan does not change that.
- **How GitHub Pages treats the old address** after a project site gets its own domain, and where the HTTPS setting lives for a site under the organization's domain. OD-16 (the editor's address) depends on both.
- **Whether TypeScript reads `gridwalk-core.d.ts` in place of the hand-written `gridwalk-core.js` once `allowJs` is on.** Spike criterion S-B10 tests it.
- **Whether the fixes made after the reviews are right.** They were not reviewed again. The adversarial reviewer also did not read stages R1.9 to R1.11, most of Run 3, the row-level security SQL, stages R2.6 and R2.7, or the three.js migration list.
- **Whether `fp-ab` should run in CI on every pull request after Run 1.** This plan runs it in CI only during the freeze, so art pull requests under D12 are not blocked. A permanent CI rule with an art exception is left open.
- **Whether the changes of 2026-12-14 are right.** The go or no-go stop, the moved freeze, the token forecast and the narrower load-order gate were checked by the advisor only, not by the two review agents.

### How this plan was made

- I read these whole: the art and content run plan, `docs/TRANSITION.md`, `docs/BACKLOG.md`, `docs/ROADMAP.md`, `docs/HISTORY.md`, `docs/SCHEMA.md`, `docs/RELEASING.md`, the editor-structure guide and its approaches file, `package.json`, the three workflow files, `scripts/fp-ab.cjs`, `scripts/build-site.mjs` and `scripts/sync-core.mjs`.
- I measured the load order myself, with the script in [tools/](2026-12-13-modernization-run/tools/loadtime-audit.mjs).
- Six research agents read the rest and reported findings with confidence marks: an inventory of browser features in the editor; Vite and TypeScript; the desktop shells; Supabase; three.js; and the tests and proofs. I read their reports, not the files behind them.
- A reference checker (Sonnet) then tested 360 paths, 75 commands and 55 counts, and found 10 errors. An adversarial reviewer (Opus) wrote 19 failure stories, two of them blockers. The advisor added four points. I checked each main claim against the code before I changed the plan.

### What changed because of the reviews

| Finding | Change |
|---|---|
| The sha256 rule compared with a commit older than a pull request that changes the build on purpose. Items in one workflow invocation run at once, so a stated order was not real. | The rule compares with the merge base. Section 4.1 says what may share an invocation. R1.1 has five ordered invocations. |
| C1 (core first) would have created files beside an existing `index.ts`, dropped `nav`, and required equal export lists that cannot be equal. | The generated file's name stays, as a hand-written re-export, until T11. The comparison checks that nothing was lost. Imports carry no extension. Two spike criteria test the route. |
| "Exactly three load-time references" did not match what the tool prints. | The tool has a `--gate` mode and a golden file. The gate is equality. |
| The owner waits were understated, and the first one blocked every lane. | The React deletions move to F4, which only T11 waits for. Section 4.1 says what each wait holds up, and names C1 as the one that stops a lane. |
| Browser scripts printed results without failing. No test ran the generators inside the minified bundle. The two builds were compared only through tolerant references. | G7; a fingerprint test inside the built page; build-against-build screenshots at zero tolerance. |
| The frozen first-person baseline could not move after C1. The Share dialog prints the page's path. | `fp-ab` learns to build a baseline with Vite, in F3. Every build is served at `/`. |
| The live site does not enforce HTTPS, and it shares its host name with five other sites. | OD-16 (the editor's address), a starting-state row, and a check in R2.0. |
| The start-up code erases a `#share=` link. | R2.5 opens with a start-up change and a browser test of the boot. |
| Sync had no rule for a map from a file, the autosave slot or a share copy. A save could land on a deleted row. A device could conflict with its own lost save. A second person inherited the first one's leftovers. | The identity rule, `delete_map` raising `rev`, the retry-first queue, the sign-out rules, and two more invariants in the random test. |
| A clean map was not in the autosave slot when the page left for Google or Discord. Mail scanners use up sign-in links. | A forced autosave before the redirect. OD-17 (email code or link). |
| An asynchronous storage interface would lose today's full-disk notice and break Safari's click rule. | Rules 5 and 6 of section 2.2, with contract tests. |
| BE1 could not pass inside its lane. An agent could edit the allow-file that constrains it. | BE1's outside files are named. Allow-files are frozen after F1. |
| Counts and labels: 12 for 13 scripts, four for five, an art-run figure that did not reproduce, issue labels that do not exist. | Corrected, with the command and the window stated. |
| The advisor's last check, after the fixes: the backend outline still said only `save_map` raises `rev`. T11 would have failed the type check of the React files if F4 was still waiting. One test file names the core by its old path. | The backend outline carries the new server rules. T11 merges after F4, and it changes two import lines in that test file. |

### What changed after the owner's first read, on 2026-12-14

The owner asked whether Run 1 is worth its size, and said the start date is open.

- Run 1 now stops after stage R1.2 (spike) for a go or no-go with measured costs. This is D23 above and OD-19 (go or no-go).
- The first-person freeze and the content pause moved from R1.1 to the go. The repository can now rest at the stop, for any length of time, while content work goes on.
- CI runs `fp-ab` only during the freeze. The earlier text would have failed art pull requests in CI once Run 1 was over.
- The freeze ends when the last conversion merges, not when T11 merges. The owner's yes on T11 no longer lengthens the pause.
- The first slice corrects `AGENTS.md`, `docs/TESTING.md` and `README.md` before the stop, because content agents read them.
- Stage R1.0 and the go each run a reference check of the outlines about to be used.
- The load-order gate failed one day after it was written. #143 (creature tokens, part 1) had added two harmless load-time reads of the core. The gate now leaves out that direction, and the golden file was measured again at `827eb4e`. Section "The load-order measurement" says why the direction is harmless.
- The budget table now forecasts tokens, from the art run's measured rate for each merged pull request. Every short report gives progress against that forecast.
- The run follows two of the owner's three rules for problems found along the way. It leaves out the third, on Opus reviews, and section 4b says why.
- [START-HERE.md](2026-12-13-modernization-run/START-HERE.md) holds the prompts that start, continue and resume the run.

### What changed on 2026-12-18

The owner asked for four things: split accounts from modernization, raise the confidence of the estimates, add CI considerations, and say whether more packages belong in the run. The source of every copied section is the plan at commit `ad7b961`.

| Part of the plan | What happened to it |
|---|---|
| Title, status and opening paragraph | Rewritten. The run no longer includes accounts. |
| "The short version for the owner" | New. |
| "What the owner decided" | Unchanged, and also copied into the accounts plan. |
| "Outcome": Run 1, Run 3 and "Not outcomes of any run" | Unchanged. |
| "Outcome": Run 2 | Moved to the accounts plan. |
| "Starting state, re-measured on 2026-12-18" and "Corrections to the stage text and the outlines" | New. Ten corrections stop an agent from failing a proof (X-1 to X-10). |
| "Starting state" as first measured | Unchanged, under a heading that says it is superseded. |
| Sections 1 and 2.1, 2.2, 2.4, 2.5 | Unchanged. Section 2.5 (switches) is also copied into the accounts plan. |
| Section 2.3 (local-first storage and sync) and section 3 (accounts and backend) | Moved to the accounts plan. A pointer keeps each section number. |
| Section 4: stage rules, Run 1 and Run 3 | Unchanged. |
| Section 4: Run 2 | Moved to the accounts plan. |
| Section 4b (orchestration) | Unchanged. Its budget table now sits under a heading that says it is superseded. |
| Section 4c (forecast) | New. It replaces the budget table, adds dollars and the share of the weekly plan allowance, and adds five cost rules. |
| The 25 percent target for Opus, in section 4b | **Replaced for this run. The owner confirmed the replacement on 2026-12-18.** The owner's own routing rule sets that target, and it still applies to every other run. Section 4c says why the forecast cannot meet it and what three measures replace it. |
| Sections 5.1 and 5.2 (CI before and after) | Unchanged. One row, the cache of Playwright browsers, is withdrawn by section 5.3. |
| Section 5.3 (CI as measured) | New. Five changes to stages (CI-1 to CI-5) and four rules for the orchestrator. |
| Section 5b (tooling and packages) | New. |
| Section 6: decisions | The account decisions moved to the accounts plan. OD-16 (the editor's address) is in both. Numbers are unchanged. |
| Section 6: costs | Unchanged, and also copied into the accounts plan. |
| Section 7 (tracking and reporting) | Unchanged. |
| Section 8: risks | Rows 12 to 15 and 21 to 23 moved to the accounts plan. Row numbers are unchanged. |
| "What I could not verify" | The Supabase and sign-in items moved to the accounts plan. |
| "How this plan was made" and the two earlier change lists | Unchanged. They mention Run 2 where the reviews found account defects. |

**What still mentions accounts in this plan.** The decision tables, the switches in section 2.5, stage R3.6 (library import and desktop sign-in), and stages R1.7 and R1.11, which leave room for accounts. Those mentions are deliberate. The stage outlines for Run 2 and the owner's setup checklist are unchanged files that now belong to the accounts plan.

**How this revision was made.** One Opus session wrote it, with three Sonnet agents: a reference check of every Run 1 claim against the code, a package study from current documentation, and a throwaway trial of three conversion steps, which passed. The CI figures come from 605 workflow runs read with `gh`. The cost figures come from the art and content run's own cost files. The evidence is kept beside the plan on the owner's PC, and the estimate evidence (`_local/research/2026-12-modernization-and-accounts/modernization/estimate/README.md`, on the owner's PC only) indexes it. No tracked file changed while this was written.

**What this revision did not do.** It did not run the trial as a pull request, so stage R1.2 (spike) is still the real test. It did not rewrite the stage outlines; the promotion gives them an amendments file that binds them. It did not answer any open decision.

### What changed after GPT Astra's review on 2026-12-18

Every earlier reviewer of this plan was a Claude model. On 2026-12-18 GPT Astra reviewed the plan, the start prompts, the run rules and the promotion script. It reported 3 blockers, 21 major findings, 3 minor ones and a note. A Sonnet agent was given 21 of the findings and opened the cited lines of 19. Every fact it opened held. Of the 24 blockers and major findings, 16 are fixed in this plan and 8 are assigned to later stages. The review and my answers are in the review record (`_local/research/2026-12-modernization-and-accounts/modernization/plan_reviewed-by-codex.md`, on the owner's PC only). The fixes below were not reviewed again.

| Finding | What changed |
|---|---|
| The promotion could fail half way and then refuse a retry. | The promotion script checks everything before its first write, runs only in a fresh worktree, and prints how to recover. Prompt 1 says the same. |
| The start line could not apply the corrections, because its writer may edit three documents only. | The promotion now writes the corrections, the additions and the assigned findings into an amendments file beside the outlines. Every outline, the proofs, the state template and the issue drafts carry a pointer to it. |
| The tracking draft and the state template still described three runs. | The promotion removes Run 2 from both. |
| Prompt 1 mixed "promote only" with "start the first slice". | Prompt 0 promotes only. Prompt 1 promotes and runs the first slice. |
| A fourth check opens a `file://` page, and more files read `legacy/` by path. | Corrections X-9 and X-10. X-3, X-6 and X-8 were sharpened. |
| Sharding, the Dependabot pause, the tool trials and the property tests were underspecified. | The additions table now gives each a contract. The Dependabot pause starts in G0, before the first package change. |
| An old autosave could be hidden by a storage change and pass every proof. | G2 gains a test that starts the new build on data written by the released editor. |
| The spending measures had no way to be measured, and no limit stopped a slice. | Section 4c says how each is measured, records "unknown" where it cannot be, and adds limits that are checked before each launch. |
| A pull request could merge with a proof missing or a browser job skipped. | Run rule 14. |
| Findings for stages after the stop, and for the desktop run. | Twelve rows under "Findings assigned to later stages". Run rule 13 stops a stage from starting while one of its rows is open. |
| Run 3 was said to run without accounts. | It cannot yet. The pointer in section 4 says so, and finding V-11 assigns the fix to stage R3.0. |
| The forecast's pull request counts did not reconcile. | Section 4c now states each count and raises Run 3. |
