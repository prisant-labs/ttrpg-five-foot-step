# How the editor is built, and a plan to build it the modern way

> **Part 3 is done (2026-12-21).** The modernization run ([the modernization run plan](../../plans/2026-12-13-modernization-run.md), Run 1) carried out what Part 3 proposed and went further. The editor is TypeScript modules in `src/editor/` and `src/core/`, built by Vite into `dist/`. The one-file copy, the section folder and the sync script are gone. Part 3 stays below as the plan written on 2026-12-13, with status notes. Part 1 teaches ideas that still hold. Part 2 measured the layout before the run.

> **Where the section files went.** The guide names the nine section files of the layout before the run. Today they map as follows. `01-model.js` is `src/core/model.ts`, `01b-library.js` is `src/core/library.ts`, `02-history.js` is `src/core/history.ts`, `06-generators.js` is `src/core/generators.ts`. `03-editor.js` is `src/editor/editor.ts`, `04-render2d.js` is `src/editor/render2d.ts`, `05-raycaster.js` is `src/editor/raycaster.ts`, and its sprites and first-person drawing now also live in `src/editor/sprites.ts`, `fp-render.ts` and `fp-shared.ts`. `07-ui.js` is `src/editor/ui.ts`. `08-io.js` is `src/editor/io.ts`. The HTML and CSS of `head.html` are `index.html`. `src/editor/main.ts` is the page's entry.

Written 2026-12-13. This guide does two things. It teaches the ideas behind how a JavaScript application is put together, using the phase 1 editor as the example. Then it sets out a staged plan to move the editor to current best practice without changing what a DM downloads.

When it was written, it was a proposal and not an approved plan. Approved build plans live in [`docs/plans/`](../../plans/), and the run plan above carried this one out. The measurements in Part 2 are of the layout before the run.

Confidence marks: **high** means checked in this repo or at a primary source. **Medium** means well-established practice that was not tested here. **Low** means my judgement or estimate.

## The short version

- **The deliverable was right, until OD-12.** This report argued for keeping one HTML file that opens from disk. The owner superseded that on 2026-12-19 (OD-12, stop building the one-file copy): the editor is now a static folder served over HTTP, and stage R1.4 C1 deleted the one-file copy.
- **The size is not a problem.** The editor downloads as about 199 KB compressed and opens in about 289 ms. (high, measured 2026-12-12 for decision D15)
- **The source structure is what falls short of best practice.** The nine source files are glued end to end into one shared scope. Nothing states which part depends on which, and no tool can check it. (high)
- **The editor is already more modular than it looks.** Eight of the nine sections are self-contained objects (`Editor`, `UI`, `IO` and others) that talk to each other through about 110 named functions. Converting them to real modules is mostly adding `import` and `export` lines. (high, measured)
- **The best-practice target is "modules in, one file out".** Write the source as ES modules. Let a bundler combine them into the same single HTML file. (medium)
- **The biggest payoff is the shared core.** Today the four core files are copied into a generated file for phase 2, and CI checks the copy. As real modules, both apps import the same files and the copy disappears. (high on the facts; medium on the payoff)
- **Timing:** start after the art and content run ([#103](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/103)) ends, because the conversion touches every file the run is editing. (high)
- **Two project rules would change.** Both are the owner's decision. (high)

"Optimized" in this guide means **safer and cheaper to change**. It does not mean faster to load, because load time is already good.

---

## Part 1. The ideas you need

### 1.1 What the build did before OD-12

The owner decided on 2026-12-19 (OD-12) to stop building the one-file copy. `npm run build` now makes the editor with Vite into `dist/`, and the page does not open from disk. The one-file build described below was deleted by stage R1.4 C1, so it is history.

Until C1, a script (`build-legacy.sh`) ran one command:

```
cat legacy/head.html legacy/01-model.js ... legacy/08-io.js legacy/foot.html > dist-legacy/gridwalk.html
```

`cat` glues the files together in order. The last lines of `head.html` (then in the `legacy/` folder) open a script tag and a wrapper function:

```html
<script>
(() => {
"use strict";
```

The last line of `08-io.js` closes the wrapper, and `foot.html` closes the script tag and the page:

```js
})();
</script>
</body>
</html>
```

Everything in between becomes the body of **one function**. That function is called once, when the page loads. (high, read from the files)

Two consequences follow, one good and one bad.

- **Good:** nothing leaks into the browser's global scope, and the output is easy to review, because it is just the source files in a row.
- **Bad:** every top-level name in every section is visible to every other section. A name in `07-ui.js` can be used in `03-editor.js` with nothing to say so. The only record of who uses what is the code itself.

### 1.2 The module pattern you already use

Open any section after `01-model.js` and you will see this shape:

```js
const Editor = (() => {
  const state = { ... };          // private: nothing outside can see it
  function pickTool(id) { ... }   // private unless returned below
  return { pickTool, init, ... }; // the public face of the section
})();
```

This is called the **module pattern** (also the "revealing module pattern"). JavaScript had no modules before 2015, so programmers used a function to create a private scope and returned an object as the public interface. jQuery-era code was built this way. (high)

The editor has eight such objects: `Library`, `Bus`, `Editor`, `Render2D`, `Raycaster`, `Generators`, `UI` and `IO`. The model section, `01-model.js`, is the exception. It declares about 60 plain constants and functions at the top level, such as `TERRAINS`, `makeMap` and `migrate`. (high)

So the editor is not a tangle. It is a 2010-style modular design that predates the language feature that now does the same job.

### 1.3 What ES modules add

ES modules (`import` and `export`) became part of JavaScript in 2015. They do formally what the module pattern does by convention.

```js
// render2d.js
import { TERRAIN_BY_ID, effSize } from "./model.js";
export function draw(ctx, level, view) { ... }
```

What that buys, in order of value for this project:

1. **Dependencies are written down.** The top of each file lists exactly what it needs and from where. A reader, a reviewer or an AI agent can see the shape of the program without reading all 7,600 lines. (high)
2. **Tools can check them.** A misspelled import fails the build instead of failing at the table. A bundler can warn about circular dependencies. A type checker can follow a function call from one file to another. (high)
3. **Private by default.** Anything not exported is invisible to other files. That is the same protection the module pattern gives, but it now covers `01-model.js` too. (high)
4. **One source of truth.** Phase 2 can import the same core files the editor uses, so nothing needs to be copied (section 1.8). (high)
5. **Dead code becomes visible.** An export that nothing imports can be found and removed. (medium)

### 1.4 Why a bundler is needed

> Superseded by OD-12 (owner, 2026-12-19): the editor is built with Vite into `dist/` and loads its script as a module, so it needs the website or a local server and does not open from disk. The reasoning below is the record of the earlier goal.

A browser can load ES modules directly with `<script type="module" src="model.js">`. That breaks the most important promise of this tool. Browsers refuse to load module files into a page opened from disk (`file://`), because each module request is treated as a cross-origin request. (medium-high: a long-standing browser security rule, not tested here) A plain inline `<script>`, which the editor uses today, has no such limit. (high: the editor opens from disk today)

A **bundler** solves this. It reads the modules, follows every `import`, and writes one ordinary script that contains all of them. The output can be wrapped in a function exactly like today's (`format: "iife"`, which stands for "immediately invoked function expression"). Then it is pasted into the HTML file. The DM gets the same kind of file as now. (high: both candidate bundlers document IIFE output)

What a bundler does to your code along the way:

- **Scope hoisting.** It puts all modules into one scope, which is what `cat` does today.
- **Renaming on collision.** If two files both have a private `clamp`, one becomes `clamp$1` or similar in the output. The source keeps its names. (medium)
- **Ordering.** It orders modules so each runs after the modules it imports.
- **Optional minifying.** It can shorten names and strip whitespace. This plan leaves that off (section 1.7).

Two bundlers fit:

| Bundler | Version | License | Notes |
|---|---|---|---|
| Rolldown | 1.3.4 | MIT | Already installed, because Vite 8 uses it. Phase 2 is built with it. It is not yet listed in `package.json` itself, so the plan would add it to `devDependencies` explicitly. (high) |
| esbuild | 0.28.2 | MIT | Very fast and widely used. It would be a new dependency. (high) |

Recommendation: Rolldown, because it adds no new tool to the repo. The spike in Stage 2 confirms that before anything depends on it. (medium)

### 1.5 Circular dependencies and load order

This is the subtle part, and the one most likely to cause a bug.

Two kinds of reference exist:

- **Call-time references** are names used inside a function body. They are looked up when the function runs, long after everything has loaded. `Editor` calling `UI.toast(...)` inside a click handler is one.
- **Load-time references** are names used by code that runs while the file is first evaluated. `const ICONS = buildIcons(TERRAINS)` at the top of a section is one.

Today the sections run in `cat` order. A load-time reference to a *later* section would already crash with "Cannot access 'X' before initialization". That error is the **temporal dead zone**: a `const` exists from the start of its scope, but it cannot be read until its line has run. The editor loads without that error. So every reference from an earlier section to a later one must be call-time. (high: this follows from how `const` works, and the editor loads)

ES modules allow **circular imports**. For example, `editor.js` can import `ui.js` while `ui.js` imports `editor.js`. This is safe when the cycle is only call-time. It breaks when one side reads the other at load time and the bundler happens to run that side first. (high, standard ES module semantics)

The rule that keeps the conversion safe has three parts:

1. Keep load-time code reading only from modules that come earlier in today's order.
2. Have the entry file, `main.js`, import the sections in today's order.
3. Move start-up work into `start()`, which runs after everything has loaded. It already lives there today (`08-io.js`, `function start`).

The bundler can then report the remaining cycles, which are known and call-time, as an allowlist. Any new cycle fails the check.

### 1.6 Reproducible builds and reviewable output

Today a reviewer can compare the output file to the sources byte for byte, because the output *is* the sources. The `AGENTS.md` rule against formatters that rewrite the editor sources exists partly to protect this. Today the same rule compares the built bundle byte for byte, and `npm run check:move` compares moved modules with the frozen sections.

With a bundler, the output is generated. Best practice treats generated output differently:

- **Review the source, not the output.** The pull request diff shows the modules that changed. That is where the meaning is.
- **Check the output by machine.** Three checks replace the eye. The build is **deterministic**: building twice, on Windows and on Linux, gives identical bytes. The size budget still applies. The behaviour checks pass unchanged (section 3.0).
- **Keep it readable anyway.** With minifying off, the output still reads like the source, so a person can open the file and follow it. (medium)

### 1.7 Why not minify

Minifying would cut the file by roughly half. (low: an estimate) It is not worth it here, for three reasons.

- **Size is not a constraint.** 199 KB compressed is small for a web page, and the budget is a guard against accidents, not a target.
- **Readability matters.** A DM or contributor can open the HTML file and read it today. Minified code is unreadable.
- **Error messages become harder.** Minified names make a reported error harder to trace back to the source.

### 1.8 One source of truth

Before stage R1.4 (core first), `sync-core.mjs` copied four section files (`01-model.js`, `01b-library.js`, `02-history.js`, `06-generators.js`) into `src/core/gridwalk-core.js` and added an `export` line listing about 60 names. The `AGENTS.md` rule is "never edit it by hand". CI runs the copy again and fails if the result differs (`.github/workflows/ci.yml`, `git diff --exit-code src/core/gridwalk-core.js`). (high)

That is a workaround for the missing modules. Generated copies are a known source of mistakes: someone edits the copy, forgets to sync, or reviews the wrong file. As real modules, the four core files can be imported by both the editor and phase 2. The copy, the sync command and the CI drift check all go away. The `export` list in `sync-core.mjs` is already the core's public interface, so it becomes `core/index.js` almost unchanged. (high on the facts; medium on how smooth it is)

---

## Part 2. What was measured (2026-12-13)

The measurements came from two throwaway scripts that read the section files of the old layout. They match names as whole words, after removing comments and strings. A text scan cannot see when a local variable shadows a top-level name, so the counts are upper bounds. The hand checks below removed the false hits that were found.

### Sections

| Section | Bytes | Lines | Public object |
|---|---|---|---|
| `head.html` | 55,686 | | HTML and CSS, and the opening of the wrapper |
| `01-model.js` | 82,169 | 1,043 | about 60 plain names, and `Model` |
| `01b-library.js` | 17,659 | 145 | `Library` |
| `02-history.js` | 4,441 | 109 | `History` |
| `03-editor.js` | 53,560 | 896 | `Bus`, `Editor` |
| `04-render2d.js` | 131,596 | 1,343 | `Render2D` |
| `05-raycaster.js` | 112,551 | 1,235 | `Raycaster` |
| `06-generators.js` | 90,381 | 927 | `Generators` |
| `07-ui.js` | 138,549 | 1,643 | `UI` |
| `08-io.js` | 19,873 | 297 | `IO`, `start()`, and the end of the wrapper |
| **Total** | **706,465** | **about 7,640** | |

### Findings

1. **The core is clean.** `01-model`, `01b-library`, `02-history` and `06-generators` use nothing outside those four files. That is why phase 2 can already import them. (high, after removing false hits on a local variable named `start`)
2. **Everything depends on the model.** `03-editor` uses 33 of its names, `07-ui` uses 32, `06-generators` 22, `08-io` 19, `04-render2d` 18 and `05-raycaster` 12. (high as upper bounds)
3. **`Editor` is the hub.** Other sections use 48 distinct `Editor.something` members. Next come `Raycaster` (14), `Generators` (13), `Render2D` (11), `IO` (10), `UI` (9), `Library` (6) and `Bus` (1). In total, the sections talk to each other through about 112 members. That is the real interface between the parts of the editor. (high as upper bounds)
4. **There are four mutual dependencies,** all between the application sections: `Editor` and `Raycaster`, `Editor` and `UI`, `UI` and `IO`, and `Raycaster` and `IO`. Each is a call-time reference, such as `Raycaster` calling `IO.noteChange()` or `Editor` calling `UI.toast(...)`. The scan also reported `Editor`–`IO` and `Generators`–`IO` pairs, but both came from local variables named `start` and are false. (high that the four pairs exist, hand-checked; medium that all their references are call-time, which follows from the rule in section 1.5)
5. **Only one top-level statement reaches across sections:** `window.Gridwalk = { Model, History, Editor, ... }` in `08-io.js`. It runs last and creates the test hook. (high for top-level lines; load-time code inside each section's wrapper was not scanned line by line)
6. **`08-io.js` was not valid JavaScript on its own,** because it ended with `</script></body></html>`. Stage 1a fixed that on 2026-12-18: the closing tags lived in a separate `foot.html`, and `08-io.js` ended with `})();`. (high)

---

## Part 3. The plan

**Status (2026-12-21): done by the modernization run.** See [the modernization run plan](../../plans/2026-12-13-modernization-run.md), whose stages R1.3 to R1.6 (the Vite build, real modules and types) did the work of Stages 2 to 5 below. Stage 1a (the foot file) was done by #210 on 2026-12-18. Stage 1b (pin the dependency graph in a test) was done by #213 (G5, the dependency-graph test) on 2026-12-19. Stage 1c (split the two largest sections) was done in part by R1.9 (module splits). R1.9 moved the object, floor and setting tables, the first-person drawing code and the sprites into their own files. It skipped the icons, textures and dialogs (`docs/BACKLOG.md`, "Remaining module splits"). The text below is the plan as written on 2026-12-13, kept for the teaching. Its file names are those of the layout before the run.

### 3.0 The proofs every stage uses

Each stage must pass its proofs before the next starts. The project already has every one of these checks.

| Proof | What it shows | Command |
|---|---|---|
| **Byte-identical output** | Nothing at all changed in what the DM downloads. Used while the build is still `cat`. | Hash the old one-file output before and after (`sha256sum`). Possible only until C1 deleted that output |
| **Unit tests** | Schema, migrations, history, generators and the map sweep behave the same. | `npm test` |
| **Generator fingerprints** | Every seed still makes the same map. | Part of `npm test`; `tests/fingerprints/generators.json` must not change |
| **First-person frames** | Normal detail draws pixel-identical frames. | `npm run fp-ab` must print 60 identical, 0 different |
| **Reference screenshots** | The editor looks the same in 16 key views. | `npm run e2e` (compares on Linux CI) |
| **In-app self-check** | The app's own checks pass (`selfCheck` in `08-io.js`). | Run by several e2e scripts |
| **Size budget** | No accidental growth. | `npm run check:size` for the Vite bundle (the old copy had its own budget until C1) |
| **Opens from disk** | The `file://` promise held. Dropped by OD-12 (2026-12-19): the editor now needs the website or a local server. | Not checked for the Vite build. The old one-file copy opened by double-click until C1 deleted it |

**Rollback** is the same for every stage: each stage is one or a few pull requests, and reverting the pull request restores the previous build.

### Stage 0. Decide and wait for the right moment

**Goal:** settle the two rule changes and the timing before any code moves.

1. **Timing.** Start after the art and content run (#103) closes. The run edits the section files in parallel lanes, and this plan touches every file, so running both together would mean constant merge conflicts. (high)
2. **Owner decision A: allow a build step for the editor.** `AGENTS.md` says the editor gets no build step. The new rule would say that the editor's *output* stays one self-contained HTML file with no outside requests, and that its *source* may be ES modules combined by the repo's bundler.
3. **Owner decision B: how the output is reviewed.** The current practice is byte-for-byte review of concatenated output. The new practice would review the source, with the output checked by the machine proofs in 3.0 plus a determinism check.
4. Record both decisions in `docs/TRANSITION.md` as numbered decisions, like D4 and D15.

**What you learn:** the difference between a rule's purpose (a file a DM can trust) and its current mechanism (no build step). The purpose stays; the mechanism changes.

### Stage 1. Groundwork that keeps today's rules

**Goal:** make the code ready for modules while the build is still `cat`. Every step here keeps the output byte-identical, so it is safe even if Stage 0 says no.

**1a. Move the closing tags into a foot file. Done on 2026-12-18 (#210).** Cut `</script>`, `</body>` and `</html>` from the end of `08-io.js` into a new `foot.html`, and add it to the end of the `cat` line. `08-io.js` keeps `})();`. Every `.js` file then holds only JavaScript.
- Proof: byte-identical output.
- Effort: S, under an hour. (low)

**1b. Pin the dependency graph in a test. Done on 2026-12-19 (#213).** Turn the Part 2 measurement into a vitest test. It fails if a core file starts using an application section, and it fails if a new cross-section name appears that is not on a short allowlist.
- Proof: the test passes, and fails on a planted bad reference.
- Why first: it stops the structure getting worse while the rest of the plan waits.
- Effort: S. (low)

**1c. Split the two largest sections at natural seams.** `07-ui.js` (1,643 lines) and `04-render2d.js` (1,343 lines) are the hardest files to work in. Cutting a file in two and listing both halves in the `cat` line in order produces **exactly the same output bytes**. That makes splitting risk-free while the build is `cat`. Good seams are the existing internal headings, for example the icon table (`ICONS`) in `04-render2d.js`.
- Proof: byte-identical output.
- Effort: S. (low)

**1d. Optional: route a few cycles through `Bus`.** `Bus` is the editor's event channel (`Bus.on`, `Bus.emit`). A call such as `Editor` → `UI.toast(...)` could become `Bus.emit("toast", ...)`, which removes one direction of a cycle. Do this only where it reads naturally. A forced event makes code harder to follow than a plain call.
- Proof: the full proof set in 3.0 (the output is no longer identical).
- Effort: S per cycle. Skip it if Stage 2's bundler handles the cycles cleanly. (low)

**What you learn:** refactoring in steps that each prove themselves. A byte-identical output is the strongest possible proof that a change did nothing.

### Stage 2. The spike: prove the bundler on a throwaway branch

**Goal:** answer "does this work?" cheaply, before committing to it. A **spike** is a quick experiment whose code is thrown away. Only its answers are kept.

Steps:
1. On a scratch branch, add `export` and `import` lines to all sections in the crudest way that works.
2. Write `main.js`, which imports the sections in today's order and calls `start()`.
3. Bundle it with Rolldown in IIFE format, with minifying off, and paste the result between `head.html` and `foot.html`.

Pass criteria. All must hold, or the plan stops here:
- The page opens from `file://` and works offline.
- `window.Gridwalk` still exists with all its members, so every e2e script runs unchanged.
- `npm run e2e`, `npm run fp-ab` and `npm test` pass.
- Building twice gives identical bytes, on Windows and on Linux.
- The output is readable, and the size stays within a few percent of today's.
- The bundler's circular-dependency report lists only the four known call-time pairs from Part 2.

If Rolldown fails a criterion that esbuild meets, switch bundlers and record why.

Effort: S to M, one sitting. (low)

**What you learn:** separating "can it work?" from "let's build it". A failed spike is a success, because it was cheap.

### Stage 3. The core becomes real modules

**Goal:** the four core files become ES modules that both apps import, and the generated copy disappears.

Steps:
1. Move the four core files into a folder of their own, for example `core/`, with names that no longer need numbers: `model.js`, `library.js`, `history.js`, `generators.js`. The numbers existed only to set the `cat` order. With imports, the order comes from the dependencies.
2. Add `export` to each public name and `import` lines at the top of each file.
3. Create `core/index.js`, which re-exports the list then in `sync-core.mjs`.
4. Point phase 2 (`src/core/index.ts`) and the tests at `core/index.js`. Keep `gridwalk-core.d.ts` as the type description, renamed to match.
5. The editor's build becomes: bundle (`core/` modules plus the six application sections, still concatenated into one temporary module that imports the core names) → paste between `head.html` and `foot.html`.
6. Delete the sync script, `src/core/gridwalk-core.js` and the CI drift check. (Done in the modernization run: C1 in stage R1.4 (#238) deleted the sync script and the drift check, and T11 in stage R1.6 (#266) deleted `src/core/gridwalk-core.js`. The core is entered through `src/core/index.ts`.)

Proofs: the full set in 3.0. The generator fingerprints matter most here, because the generators move. The same code with the same random-number stream must give the same maps, and rule 3 in `AGENTS.md` (generators are deterministic) is checked by the fingerprints.

Effort: M. (low)

**What you learn:** the "strangler fig" pattern, named after a vine that grows around a tree until it replaces it. New structure grows around the old one piece by piece, and the system keeps working the whole time. The temporary concatenated module in step 5 is the old tree, still standing while the new one grows.

### Stage 4. The application sections, one per pull request

**Goal:** turn each application section into a module, starting with the ones that depend on the fewest others.

Order, by dependency:
1. `Render2D`. It uses only the core.
2. `Raycaster`.
3. `IO`.
4. `UI`.
5. `Bus` and `Editor` last, because `Editor` is the hub that 48 members' worth of calls point at.

Each pull request does four things:
- It turns the section's wrapper into a module that exports its object, for example `export const Render2D = ...`.
- It adds imports for what the section uses.
- It removes the section from the temporary concatenated module.
- It keeps `main.js` importing in today's order, so load order does not change (section 1.5).

Proofs: the full set in 3.0, every time.

Effort: S to M each, so M to L in total. (low)

**What you learn:** dependency order. Converting leaves first (the parts nothing else needs) and the hub last keeps every step small.

### Stage 5. Guardrails that keep it good

**Goal:** the structure stays clean without anyone remembering to check.

- **Cycle check.** Turn the bundler's circular-dependency warnings into a test with an allowlist of the known pairs. A new cycle fails CI.
- **Determinism check.** CI builds the editor twice and compares the bytes.
- **Type checking without rewriting.** TypeScript can check plain JavaScript files through JSDoc comments, with `checkJs` turned on per file. It rewrites nothing, so it respects the rule against tools that rewrite the editor sources. Start with the core, which already has a hand-written type description. (medium: TypeScript 7 in this repo was not tested with `checkJs`)
- **Keep the size budget** in the new build script, unchanged.

Effort: S to M. (low)

### Stage 6. Update the documents

- `AGENTS.md`: the "Two apps in one repo" paragraph, the commands list (the sync command went away), and the two rules from Stage 0.
- `docs/TESTING.md`: the new determinism and cycle checks.
- `docs/ROADMAP.md` and the `README.md` file map.
- `CHANGELOG.md`, under "For developers". DMs see no change, which is itself worth saying.

### Summary of stages

| Stage | What changes | Output identical? | Effort (low confidence) |
|---|---|---|---|
| 0 | Decisions and timing | Yes, no code | |
| 1a–1c | Foot file, dependency test, split big files | Yes | S each |
| 1d | Optional cycles via `Bus` | No | S each |
| 2 | Throwaway spike | n/a | S to M |
| 3 | Core as modules, generated copy deleted | No; behaviour identical | M |
| 4 | Six application sections as modules | No; behaviour identical | M to L |
| 5 | Guardrails | No change to output | S to M |
| 6 | Documents | No change to output | S |

---

## Part 4. What this means for phase 2

Decision D4 (phase 1 first) paused phase 2 because porting takes weeks in which the table gets nothing new. This plan changes that trade.

- **The core is shared for real.** Phase 2 already depends on the core. After Stage 3 it imports the same files the editor ships, with no copy in between. (high)
- **Later sections can be shared too.** After Stage 4, `Generators`, `History` and parts of `Render2D` are importable modules. The phase 2 port could reuse pieces instead of rewriting them. (medium)
- **The case for phase 2 narrows.** Its remaining advantages are React for the interface, TypeScript, and a real 3D view. Modules and tooling, the "maintainability" half of its purpose, would already exist in phase 1. (low: a judgement)

---

## Part 5. Alternatives considered

| Alternative | Why it is not the recommendation |
|---|---|
| **Change nothing** | Safe, and the size is fine. The cost is that dependencies stay invisible and the generated core copy stays, while phase 1 keeps growing. Stage 1 alone captures part of the benefit with no rule change. |
| **Native modules with no bundler** | Pages opened from `file://` cannot load module files, which breaks offline use. |
| **Load heavy parts on demand** | It breaks the one-file promise to save milliseconds that nobody notices. |
| **Compress the code inside the file** | It solves a size problem that does not exist, and makes the file unreadable. |
| **A website app that installs for offline use (PWA)** | It loses emailing the file and depends on the website staying up. |
| **Finish phase 2 first** | It is the right end state if the owner restarts it, but it costs weeks. This plan is useful either way, because phase 2 needs the core as modules too. |
| **Convert straight to TypeScript** | It is a bigger change in every file at once. Modules first, then optional type checking through JSDoc (Stage 5), gets most of the benefit in smaller steps. |

## Part 6. Risks and how the plan handles them

| Risk | Mitigation |
|---|---|
| A load-time reference runs before its module, causing a temporal-dead-zone crash | `main.js` imports in today's order (section 1.5). The spike's cycle report and the e2e run catch it at once, because the page would fail to start. |
| A generator consumes random numbers differently after the move | The fingerprints test fails on any changed map. Nothing in the plan edits generator logic. |
| The bundler renames something that a test reaches by name | The test hook is an explicit object on `window` (`window.Gridwalk`), and bundlers do not rename properties of an object assigned to `window`. The spike checks every e2e script. |
| Output differs between Windows and Linux | The determinism check runs on both, and line endings are fixed to LF by `.gitattributes`. |
| The conversion collides with ongoing feature work | Start after #103 (the art and content run). Land Stage 4 one section per pull request, so each one is small. |
| Agents and contributors keep following the old rules | Stage 6 updates `AGENTS.md` in the same pull requests that change the build. |

## Glossary

- **Bundler:** a tool that follows `import` statements and writes the modules out as one script.
- **Call-time reference:** a name used inside a function, looked up only when the function runs.
- **Deterministic build:** the same input always gives the same output bytes.
- **ES modules:** JavaScript's built-in `import` and `export`, standard since 2015.
- **IIFE:** a function that is defined and called at once, `(() => { ... })()`. It creates a private scope.
- **Load-time reference:** a name used by code that runs while a file is first evaluated.
- **Module pattern:** the pre-2015 way to make a module from an IIFE that returns a public object.
- **Scope hoisting:** a bundler putting all modules into one shared scope, renaming clashes.
- **Spike:** a short, throwaway experiment that answers one question.
- **Strangler fig:** replacing a system piece by piece while it keeps running.
- **Temporal dead zone:** the span in which a `const` or `let` exists but cannot be read yet, from the start of its scope until its line runs.

## What is verified and what is not

**Verified (2026-12-13):**
- How the build works, where the wrapper opens and closes, and that the old `foot.html` held the closing HTML tags (history, since the one-file build is gone).
- Section sizes, line counts and the eight namespace objects.
- The dependency counts in Part 2, as upper bounds, with the `start` false hits removed by hand.
- How `sync-core.mjs` built the core copy and how CI checked it (history, since C1 in stage R1.4 (#238) deleted both).
- Rolldown 1.3.4 (MIT) is installed through Vite, and esbuild 0.28.2 is MIT. Both document IIFE output, and Rolldown documents a circular-dependency check.
- Load-time and size figures, from decision D15's measurement on 2026-12-12.

**Not verified:**
- Nothing in Stages 1 to 6 has been built or run.
- That a bundled IIFE keeps every e2e script working. That is the spike's job.
- That Rolldown's output is byte-identical between Windows and Linux.
- TypeScript 7's `checkJs` support in this repo.
- Every effort estimate.
- Load-time code inside each section's wrapper was not scanned line by line. The `cat` order guarantees today's references point backwards, but each was not checked individually.
