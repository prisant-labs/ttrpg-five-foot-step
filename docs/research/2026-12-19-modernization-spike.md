# Modernization spike: the Vite build, the type route and a desktop shell

Date: 2026-12-19. Status: result of stage R1.2 of the [modernization run](../plans/2026-12-13-modernization-run.md). This report records what three throwaway trials found. It does not decide anything for the owner, except where the plan's own gate rules say what happens next.

Confidence marks: **high** means a command's output or a CI log shows it. **Medium** means a judge's reading of that output. **Low** means inference. Where the verdict says "not determined", this report says the same and does not guess.

## Short answer

- The conversion design is sound. The build half is high confidence, and the type route is medium confidence. No stage needs a re-plan. (The gate flag `stop_for_replan` is false.)
- One gating criterion failed as run: S-B9 (import with no file extension after a rename to `.ts`). It did not fail on the import convention. It failed on two type-check details, and both have a known fix. The outlines of stages R1.4 (core first) and R1.6 (TypeScript) were corrected in this pull request.
- The two tool checks for stage R1.3 are settled: oxlint for the import check (S-B11) and dependency-cruiser for the dependency check (S-B12). No hand-written fallback is needed for either.
- The desktop shell passed every Windows criterion, and the Mac criteria that CI could run. One fact that decides the shell choice is still open: whether Walk locks the pointer on a Mac (S-D2). It needs the owner to try the Mac build.
- An Electron trial is not needed, unless S-D2 fails on the Mac. (The gate flag `electron_needed` is false.)

## What was tried

Three trials ran in parallel, each on its own branch and its own worktree. All three branches are kept, unmerged, until Run 3 starts. They are throwaway: nothing from them merges except this report.

| Trial | Branch | Final commit | What it tried |
|---|---|---|---|
| Build A | `spike/modernization-build-a` | `c175100` | S-B1 to S-B10: a Vite build of the editor, with a small plugin that joins the nine sections, then with `04-render2d.js` as a real module, and the type route. |
| Build B | `spike/modernization-build-b` | `4970f97` | S-B11 and S-B12: which tool checks imports (M2) and the dependency graph (P7). |
| Shell | `spike/modernization-shell` | `f8a1c61` | S-D1 to S-D7: the built editor inside a Tauri 2 shell on Windows, and on a Mac through CI. |

Each criterion was run by an implementer, re-run by a verifier on the recorded commit, and then judged. The judge's verdict wins where a trial's own row and the re-run differ. One example is S-B9, where the trial recorded Windows as a pass and the re-run showed a fail.

## Results by criterion

"Windows" means a local run on Windows. "Linux CI" and "macOS CI" mean a GitHub Actions run, linked on first use. Commits are on the trial's branch.

### Build criteria (S-B)

| Criterion | What it tests | Result | Where it ran | Evidence |
|---|---|---|---|---|
| S-B1 | Vite builds the nine joined sections, and proofs P2, P3 and P4 pass. | **Pass** | Windows, Linux CI | At `6d62156`, `fp-ab` printed "60 identical, 0 different" and the suite printed "All phase 1 scripts passed on chromium." with the self-check at 13 of 13. [Linux CI run 50486721845](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50486721845) (commit `2ad3995`, all five jobs green) printed "All 18 screenshots match their reference images." and the same `fp-ab` line. |
| S-B2 | The same proofs pass with `04-render2d.js` as a real module. | **Pass** | Windows, Linux CI | At `dc02073`, "8 modules transformed", `fp-ab` "60 identical, 0 different", and the load-order gate listed one load-time cross-section read, "05-raycaster -> 04-render2d: Render2D.kit", which runs after 04. The module run order was "core, render2d, main" with 0 page errors. The same Linux run printed 18 matching screenshots for the module build. |
| S-B3 | Two builds on one system are byte-identical, and Windows equals Linux. | **Pass** | Windows, Linux CI | At `5628a20`, two builds gave equal files. [Linux CI run 50486642072](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50486642072) printed "two builds are byte-identical; hashes equal the Windows ones". |
| S-B4 | The inline style block is byte-identical to `head.html`'s. | **Pass** | Windows, Linux CI | At `2ad3995`, "STYLE BLOCK IDENTICAL, byte for byte" (47,903 characters on both sides, for the module build too). Linux run 50486721845 printed 18 matching screenshots for both builds. The style block needs `build.cssMinify: false`. |
| S-B5 | M3 (types-only proof) passes on `02-history.js` as TypeScript and catches a planted runtime change. | **Pass** | Windows only | At `ced8afd`, the clean file passed with exit 0. A planted `?? 0` failed with exit 1 ("LogicalExpression" against "CallExpression"). A planted `enum` failed `tsc` with TS1294. Linux and macOS are not determined. |
| S-B6 | Measure the bundle's raw and compressed sizes. | **Pass** | Windows | At `7567787` the sizes reproduced exactly. See Measurements below. |
| S-B7 | M2 catches a planted missing import of `History`. | **Pass** | Windows only | At `7401892`, the clean run printed "passed: 9 modules". After the `History` import was deleted from `src/spike-modules/raycaster.js`, it failed with exit 1. With the owned-name rule switched off, it passed again, so that rule is what catches the defect. The clean pass alone is weak evidence, because the same walker wrote the import lists. Linux and macOS are not determined. |
| S-B8 | With the switch off, the page fetches no extra chunk. | **Pass** | Windows, Linux CI | At `4a78d75`, "chunk requests = 0" with the switch off and "= 1" with it on. [Linux CI run 50488958043](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50488958043) passed both chunk-switch jobs. |
| S-B9 | An import with no file extension resolves after the target is renamed to `.ts`, under `vite build`, `vitest` and `tsc --noEmit`. | **Fail** | Windows | At `c175100`, the import itself resolved in all three tools, and the bundle held the history code. The criterion failed because `tsc --noEmit` exits non-zero in both settings. With `allowJs` off, `src/core/history.ts` cannot import its untyped `./model` sibling (TS7016). With `allowJs` on, one stale directive fails (TS2578, `tests/backlog-page.test.ts` line 4). Linux and macOS are not determined. |
| S-B10 | The four core files as modules behind a hand-written `src/core/gridwalk-core.js`, with `gridwalk-core.d.ts` unchanged. | **Pass** | Windows only | At `0ccd277`, with `allowJs` off, the build passed, "385 passed" tests, and `tsc --noEmit` passed. The diff of `gridwalk-core.d.ts` was 0 bytes. With `allowJs` on, the only error was the stale directive of S-B9, which sits outside the core move. Linux and macOS are not determined. |
| S-B11 | Which tool is the M2 check: Biome, oxlint or the type checker with `checkJs`. | **Pass** | Windows only | At `5f03938`, oxlint caught every case with plain configuration. See the tool record below. No CI run was made. |
| S-B12 | dependency-cruiser on a forbidden import, a new cycle and a `.js` file importing a `.ts` file. | **Pass** | Windows only | At `4970f97`, it caught all four cases and left the clean control alone. See the tool record below. No CI run was made. |

### Shell criteria (S-D)

| Criterion | What it tests | Result | Where it ran | Evidence |
|---|---|---|---|---|
| S-D1 | The built editor loads in the Tauri shell with no console error, and the self-check passes. | **Pass** | Windows, macOS CI | At `ee92ba2` on Windows: self-check count 13, all ok, no console errors, origin `http://tauri.localhost`. [macOS CI run 50488579850](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50488579850) (commit `f8a1c61`, a descendant of `ee92ba2`) reported origin `tauri://localhost`, self-check count 13, all ok, no errors. |
| S-D2 | Walk locks the pointer. | **Not determined** | Windows pass, Mac not run | At `ee92ba2` on Windows, the click landed on the Walk canvas and the lock was granted. Escape left Walk and released the lock. No Mac run exists, because it needs a person. No WebdriverIO check was written. |
| S-D3 | A preference survives an app restart, and the origin is recorded. | **Pass** | Windows, macOS CI | Windows: the detail preference stayed "normal" across a graceful close. Mac, in run 50488579850: the second run read back the value the first run had set. Origins are `http://tauri.localhost` and `tauri://localhost`. |
| S-D4 | A native Save window writes a map file, and a native Open window reads it back byte for byte. | **Pass** | Windows only | At `ee92ba2`, the saved file was 161,473 bytes and matched the editor's JSON. The opened file matched the disk bytes. The editor source needed no change for Save. The Mac is not determined, because its dialogs need a person. |
| S-D5 | Bird's-eye opens in a second window with the network off and receives the map. | **Pass** | Windows only | At `a1ca74e`, the viewer window loaded three.js from the app's own origin, had no errors, and received a map of 3 levels. The shell needs an `on_new_window` handler for this. The Mac was not tried. |
| S-D6 | A deep link reaches the running app. | **Pass** | Windows, macOS CI | At `3e294ae` on Windows, the link reached the Rust side and the page, with 1 shell process. In run 50488579850 the link reached both on the Mac, from the bundled build. A cold start by link was not tried. |
| S-D7 | Record installer sizes and start-up times. | **Pass** | Windows, macOS CI | See Measurements below. On a shared CI virtual machine the Mac start-up times are not representative. |

## The gates and what they mean for the next stages

The plan names six criteria that gate the run: S-B1, S-B2, S-B5, S-B7, S-B9 and S-B10. The S-D results inform OD-2 (the shell choice) and do not gate Run 1.

| Gate | Value | What it means for the next stages |
|---|---|---|
| `failed_gating` | S-B9 only | The plan says that if only S-B9 or S-B10 fails, the judge names the import convention and the type route that worked, and stages R1.4 and R1.6 are corrected before they start. The corrections follow. |
| `stop_for_replan` | false | S-B1 and S-B2 passed, so the conversion design stands, and no re-plan is needed. |
| `electron_needed` | false | The Electron trial runs only if S-D2 fails on a Mac. S-D2 is not determined. |

The corrections the judge names (confidence: high for the import convention, medium for the type route):

- **Import convention.** Imports between modules carry no file extension. A `.js` importer still resolves a target that was renamed to `.ts`, under `vite build`, `vitest` and `tsc` with `allowJs` on.
- **Type route for stage R1.4.** The plan's route works: `allowJs` off, with a hand-written `gridwalk-core.js` behind the unchanged `gridwalk-core.d.ts` (S-B10 passes). That file must list the names explicitly, because `export *` leaks internal names.
- **Type route for stage R1.6.** Task T0 turns `allowJs` on, as the plan already says. In the same pull request it deletes the `@ts-expect-error` directive at `tests/backlog-page.test.ts` line 4, which `allowJs` makes unused (TS2578). No conversion may run with `allowJs` off before task T11, because a typed `.ts` file that imports an untyped `.js` sibling fails with TS7016. The review of this report added one step that the verdict does not name: T11, which turns `allowJs` off again, must put the directive back, because `scripts/backlog-page.mjs` stays JavaScript and has no types without `allowJs` (medium confidence, reasoned from the code, not run).
- **Dependency rule.** Do not turn on dependency-cruiser's `js-not-to-ts` rule as a failing check before T11 (see S-B12 below).

## The tool chosen for each check

Stage R1.3's first pull request (F1) may not start without this record. It keeps the command names `check:imports` and `check:deps`, so proofs M2 and P7 keep their commands.

### S-B11: the M2 check (`check:imports`)

**Chosen tool: oxlint 1.98.0 (MIT).** It catches every planted case with plain configuration, so no hand-written fallback is needed. Confidence: high, from the case table at `5f03938` on `spike/modernization-build-b`. The cases ran on a scratch copy with four sections, about 2,500 lines, not on all nine modules. So F1 must also show a clean oxlint run on the real modules.

| Case | oxlint | Biome 2.6.11 | Type checker with `checkJs` |
|---|---|---|---|
| Clean control | Clean | Clean | Clean |
| Missing `History` import | Caught (`no-undef`, with the `builtin` environment only and an explicit list of globals that leaves out `History`) | **Missed** (exit 0, clean) | Caught (TS2304) |
| Free browser name off the list, such as `document` | Caught (`no-undef`) | **Missed** | Caught |
| Platform rule 11, bare globals (`localStorage`, `sessionStorage`, `showOpenFilePicker`, `FileReader`, `location`, `history`) | 6 of 6 (`no-restricted-globals`) | 6 of 6 | 6 of 6 |
| Platform rule 11, members (`window.open`, `window.localStorage`, `window.location`, `window.history`, `navigator.clipboard`) | 5 of 5 (`no-restricted-properties`) | 5 of 5, with a GritQL plugin | 5 of 5, with hand-narrowed `window` and `navigator` types |

Biome is rejected for M2, because its case table shows it missing both cases above. This reverses the plan's first choice in section 5b. The trial explains the miss by Biome's `noUndeclaredVariables` rule treating browser globals as declared; the re-run checked the table, not that explanation. The type checker catches everything, but only with an error-text filter and hand-narrowed types. F1 keeps the planted `History` test, so that a browser environment added later fails the check. One case was not tested, and it is blind for every tool: names reached by string, such as `window["Editor"]`, and computed access such as `window["open"]`.

### S-B12: the dependency check (`check:deps`)

**Chosen tool: dependency-cruiser 18.9.1 (MIT).** It accepts TypeScript 7.1.2 (its supported range is `>=7.1.0 <8.0.0`). It caught all four cases, so no hand-written `check-deps.mjs` is needed. Confidence: high, from the case table at `4970f97` on `spike/modernization-build-b`.

| Case | Result |
|---|---|
| Clean control | Exit 0 |
| A forbidden import of the editor from the core | Exit 1, rule `core-not-to-editor` |
| A new cycle | Exit 1, rule `no-circular` |
| A `.js` file that imports a `.ts` file, with no extension, with `.ts`, or with `.js` | Exit 1, rule `js-not-to-ts` |
| A `.js` file that imports a missing file | Exit 1, rule `not-to-unresolvable` |

It resolves an extensionless `.js`-to-`.ts` import to the `.ts` file. It cannot tell an extensionless import from an explicit one, so `js-not-to-ts` bans every such import. Stage R1.6 leaves `.js` importers pointing at renamed `.ts` files on purpose. So the rule must stay off, or report without failing, until T11.

## Measurements

These are the numbers as the verdict gives them.

- One-file editor: 958,440 raw, 275,516 gzip and 225,868 brotli bytes.
- Vite step 1 (nine sections joined): 577,503 raw, 192,207 gzip and 162,853 brotli bytes (`index.html` 59,933 plus JavaScript 517,570). Step 2 (`04-render2d.js` as a module): 577,288 raw, 192,208 gzip and 162,985 brotli bytes.
- Proposed budget at plus 15 percent, which is the trial's arithmetic and not yet a decision: entry JavaScript 595,000 raw, total 664,000 raw and 221,000 gzip.
- Build identity: the Windows and Linux builds are byte-identical at `5628a20` (`index-BPlWr6Rl.js`, sha256 starting `b058248e` and ending `c1326e`). Build time is 0.2 to 0.9 seconds.
- Dummy chunk: 2,050 bytes. It adds about 1,900 bytes to the entry.
- Tauri on Windows: executable 8,288,768 bytes, MSI 3,104,768 bytes, NSIS 2,292,047 to 2,295,996 bytes. Start-up took 605 to 954 ms over six runs.
- Tauri on the Mac (aarch64, ad hoc signed): `.app` 5,488 KB, dmg 2,488,610 bytes. Start-up took 4.6 to 11.7 seconds on a shared CI virtual machine, which is not representative.
- Run times: the Windows e2e suite takes about 11 to 15 minutes, and the Linux CI e2e job about 20 minutes. M3 takes under 1 second. A run of S-B9 or S-B10 takes about 40 seconds.

## The desktop shell and OD-2

OD-2 (the shell choice) keeps its conditional recommendation: **Tauri 2, if Walk locks the pointer on the owner's Mac.** Confidence: medium.

- Every Windows criterion passed.
- On the Mac, CI showed the editor loading with 13 of 13 self-check entries, a preference surviving a restart, and a deep link reaching the bundled app.
- The Windows installers are 2.3 to 3.1 MB and the Mac dmg is 2.5 MB. The verdict compares this with about 100 MB for Electron.
- Windows start-up is under 1 second.

Five things would change or qualify the recommendation:

1. Pointer lock failing on the Mac, in WKWebView (WebKit bug 244648), switches the recommendation to Electron and triggers the Electron trial.
2. Native Save and Open failing on the Mac, on the owner's try, would weigh the same way.
3. The second Bird's-eye window failing on the Mac would weigh the same way.
4. The owner may refuse the MPL-2.0 Rust crates that Tauri pulls in (see the next-stages section).
5. Two findings hold for either shell and do not decide the choice: the need for a flush on quit, and the Tauri plugins exposing no JavaScript globals.

## What was not determined, and how to settle it

| Open item | How a person can settle it |
|---|---|
| S-D2, Mac pointer lock. This decides OD-2, and Electron only if it fails. | The owner's try, below. |
| S-D4 and S-D5 on the Mac (native Save and Open, and the second Bird's-eye window). | The same try. |
| Whether the owner accepts the MPL-2.0 Rust crates beside the AGPL licence. | The owner decides. |
| Linux and macOS runs of S-B5, S-B7, S-B9 and S-B10. | Not run. F1's CI runs on Linux only, so it settles the Linux half. The project has no macOS CI job, so the macOS half stays not determined. The risk is low, because the tools do not depend on the operating system. |
| The content of the one HUD-sized box that differs between two Windows runs of one build (S-B4, 2 frames, 28 by 22 pixels). | Open the two screenshots and look. Its content is inferred to be a frame counter, but nobody showed it. |
| High-texture parity, the network count on a `file:` page, and the share-link target, all against the Vite build. | Unproven until the HTTP variants of G3 and the texture hook of F2 exist (rows X-8 and X-9 of the run's amendments). |
| The Electron trial. | Not run and not needed, unless S-D2 fails on the Mac. |
| A record of one workflow run on `main`, which the stage gate asks for. | The orchestrator makes it. The judge did not. |

### The owner's try on the Mac

Open the [macOS CI run 50488579850](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50488579850) and use its artifact `spike-shell-mac`. A re-run replaced the artifact once, so always take the current one from the run page. It expires on 2027-01-02. A re-run of the workflow makes a new one. The app runs on Apple Silicon only and is signed ad hoc.

1. Download: open the run page, scroll to Artifacts, download `spike-shell-mac`, and unzip it to get `SpikeShell.app`.
2. First open: macOS will refuse a plain double click. Right-click (or Control-click) `SpikeShell.app`, choose Open, then Open again in the warning. If it still says it is damaged, run `xattr -dr com.apple.quarantine SpikeShell.app`.
3. In the app, press Escape on the map picker, choose a setting with floor (or load a sample), click the Walk button, then choose Mouse lock in the bar at the bottom and click the view.
4. Check pointer lock: the cursor should vanish, and moving the mouse should turn your head. M frees the mouse, and Escape should leave Walk and return the cursor.
5. Also try File, Save and File, Open (the native windows) and the Bird's-eye New tab button. Report anything that does nothing.

## What the next stages must know

These items come from the judge's design paragraph and the trials' findings. Each is one short paragraph.

**1. A missing import is invisible to the build (stage R1.3, F1).** The build gives no warning for a missing import. So M2 is mandatory, and oxlint is the tool. The clean pass of S-B7 is not independent evidence, because the same walker wrote the import lists, so keep the planted `History` test.

**2. High-texture parity and the other `file:` checks were not run against Vite (F2).** Nothing in the 27-step suite failed against either Vite build. But the four `file:` exceptions open the one-file build, so they did not exercise Vite. X-9 still needs F2's test hook.

**3. Moving the four core files breaks other scripts (stage R1.4).** The move breaks `build-legacy.sh`, `sync-core` and the trial's `vite.editor.config.ts` (on `main`, F2's `scripts/vite-sections.mjs`), which read the legacy core files. It forces edits to `tests/section-deps.test.ts` and `tests/pack-sewers.test.ts`. So R1.4 must come after the flip. The hand-written `gridwalk-core.js` must list names explicitly, so the plan's "four lines" are four lines that each carry a long name list.

**4. `fp-ab` needed five changes to serve a Vite build over HTTP (F2).** These changes exist only on the trial branch `spike/modernization-build-a`, and F2 makes them on `main`. On that branch, `fp-ab` copies a build (an `.html` file or a folder) into a temporary folder and serves it with `e2e/serve.cjs`. The hook search covers every `.html` and `.js` file of the build. After load it checks that `Gridwalk.Raycaster.__abPrep` exists, and it fails loudly if not. It applies the `</head>` style patch to the copied page. It takes a new option, `--candidate <path>`, which accepts a built file or a folder. A minified Vite build keeps the property names `__abPrep` and `__abRows`, so the built-in hooks survive. On the same branch, `e2e/serve.cjs` gained `FFS_E2E_ROOT=<folder>`, which `main` does not have yet.

**5. dependency-cruiser's rule conflicts with R1.6's transitional state.** Its `js-not-to-ts` rule bans every `.js`-to-`.ts` import. Stage R1.6 creates such imports on purpose. F1 must not turn the rule on as a failing check before T11.

**6. Several criteria ran on Windows only.** S-B5, S-B7, S-B9 and S-B10 ran on Windows only. F1's CI is where Linux gets its first run.

**7. The clean pass of S-B7 is not independent evidence.** The planted failure is the real proof. Keep a planted failure in the test for M2.

**Tools and licences the trials used.** The project's list names MIT, Apache-2.0, ISC and BSD. Every package added directly is on that list.

| Tool | Version | Licence |
|---|---|---|
| vite (already a devDependency) | 8.4.1 | MIT |
| rolldown (already a devDependency, for `rolldown/parseAst`) | 1.3.4 | MIT |
| typescript (already a dependency) | 7.1.2 | Apache-2.0 |
| Node `module.stripTypeScriptTypes` | Node 22.23.5 | MIT (Node.js) |
| oxlint | 1.98.0 | MIT |
| dependency-cruiser | 18.9.1 | MIT |
| @biomejs/biome (rejected for M2) | 2.6.11 | MIT OR Apache-2.0 |
| @tauri-apps/cli (npm devDependency) | 2.13.1 | Apache-2.0 OR MIT |
| tauri, tauri-build, and the plugins dialog, fs, deep-link and single-instance (crates) | 2.13.1, 2.8.1, 2.9.0, 2.8.0, 2.6.3 and 2.5.5 | Apache-2.0 OR MIT |
| serde_json (crate) | 1.0.157 | MIT OR Apache-2.0 |
| wry (transitive crate) | 0.58.2 | Apache-2.0 OR MIT |
| tao (transitive crate) | 0.38.0 | Apache-2.0 |
| Rust and cargo (toolchain, not shipped) | 1.96.0 | MIT OR Apache-2.0 |

**The MPL-2.0 crates are the owner's call.** Tauri pulls in transitive Rust crates under MPL-2.0: `cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext` and `selectors`. The project's list names MIT, Apache-2.0, ISC and BSD, and MPL-2.0 is not on it. MPL-2.0 is file-level copyleft and is usually compatible with the AGPL (medium confidence). The tree also holds a BSD-3-Clause or MIT crate (`brotli-decompressor`) and crates under Unicode-3.0. The trial does not decide whether the MPL-2.0 crates are acceptable.

**A desktop shell needs a flush on quit.** In the Windows trial, a forced kill (`taskkill /F`) lost `localStorage` that had been written seconds earlier, because WebView2 flushes lazily. A graceful close kept it. A real shell should flush on quit, and the editor's autosave should not be the only copy. This holds for either shell.

**Tauri plugins expose no JavaScript globals.** With `withGlobalTauri`, `window.__TAURI__.dialog`, `.fs` and `.deepLink` were not defined in these versions. The shell calls plugin commands through `core.invoke`, or an editor build bundles the `@tauri-apps/plugin-*` packages. The Bird's-eye window needs an `on_new_window` handler that returns Create.

**One wording question, now settled in the R1.3 outline.** S-B4 needed `build.cssMinify: false` to keep the style block byte for byte. The R1.3 outline listed "Turning minification off to make outputs comparable" under ALREADY RULED OUT. Read with its reason, which is that the fingerprint test and the screenshots cover the bundle, that line is about the JavaScript bundle, so the two do not conflict in intent. But the line did not say so, and F2 did not mention the setting. This pull request makes the outline say both: the ruled-out line now names JavaScript minification, and the F2 row sets `build.cssMinify: false` for CSS only.

## Corrections made to the outlines in this pull request

The plan's gate says the briefs of stages R1.4 and R1.6 are corrected before they start, and that F1 may not start without the judge's tool record. This pull request changes three outlines in `docs/plans/2026-12-13-modernization-run/workflows/` for the spike, and one line of a fourth, `r1-05-peel.md`, which now names the `STILL_JOINED` list in `tests/section-deps.test.ts`. It changes nothing else in them:

- **`r1-04-core-first.md`.** A note at the top says the route was tried and works. Step 4 now asks for four explicit `export { ... } from` lines, not `export *`, and for a second comparison against the generated file's names. The ruled-out line about export lists now says which comparison it means.
- **`r1-06-typescript.md`.** A note at the top gives the two real reasons S-B9 failed. The task T0 row adds `tests/backlog-page.test.ts`, and the `allowJs` step says to delete the stale directive in the same pull request. A new step 7 says to leave `allowJs` on until T11. A new rule keeps `js-not-to-ts` off, or non-failing, until T11. The T11 row puts the directive back when it turns `allowJs` off.
- **`r1-03-flip.md`.** The F1 row now names oxlint and dependency-cruiser, and says no fallback is needed. The F2 row points to the list of what `fp-ab` and `e2e/serve.cjs` need for a Vite build (item 4 of the next-stages section), and sets `build.cssMinify: false`. The ruled-out line about minification now says it means JavaScript.

The same pull request also corrects the lines of `AGENTS.md`, `README.md`, `CHANGELOG.md` and several documents under `docs/` that the first slice (ten pull requests, #208 and #210 to #218) made untrue. The pull request description lists them.

## Evidence

Everything above comes from the three branches and these CI runs. All runs finished with success.

- [Run 50486642072](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50486642072): S-B3, hashes of both builds on Linux.
- [Run 50486721845](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50486721845): S-B4, e2e, 18 screenshots, style block and `fp-ab` for both builds on Linux.
- [Run 50486972397](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50486972397): the push of the S-B6 commit.
- [Run 50488958043](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50488958043): S-B8, with the chunk-switch jobs.
- [Run 50488579850](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50488579850): the shell on a Mac, at `f8a1c61` (second attempt, which made the current artifact).
- [Run 50487227836](https://github.com/prisant-labs/ttrpg-five-foot-step/actions/runs/50487227836): the same workflow at the first shell commit, before the plugin command fix.

Build B made no CI run. Its results come from a Windows run on `spike/modernization-build-b`.
