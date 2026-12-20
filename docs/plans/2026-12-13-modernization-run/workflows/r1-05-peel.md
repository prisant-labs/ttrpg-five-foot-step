# R1.5 (peel sections): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-10, GO-11 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.5](../../2026-12-13-modernization-run.md#r15-peel-sections-each-application-section-becomes-a-module). Shared rules: [README.md](README.md).

## Shape

Shape A, one pull request per invocation, six invocations in order. Each peel builds on the one before, so they do not run in parallel.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 6 | One per pull request |
| Verifier | haiku | low | 6 | M1, M2 and the proofs |

## Items

| Id | Branch | From | To | Specific to this item |
|---|---|---|---|---|
| S1 | `refactor/peel-render2d` | `legacy/04-render2d.js` | `src/editor/render2d.js` | It uses only the core. It lists `tests/viewer-parchment.test.ts` among its files, read through the C0 helper (X-2, the parchment test reads `legacy/04-render2d.js`). |
| S2 | `refactor/peel-raycaster` | `legacy/05-raycaster.js` | `src/editor/raycaster.js` | The line `const KIT = Render2D.kit` (line 738; the stage-start check of 2026-12-20 found the earlier cite of 736 two lines off) reads `Render2D.kit` at load. It imports `Editor` and `IO` from the joined remainder for use at call time. S2 moves the section whole, as the ruled-out line requires, so M1 holds. The amended rule for `render()` (its own module, no Editor, UI or IO import, no `document` or `window`) is met by a required split in R1.9, X7 (the `render()` split). Until then no pull request adds an Editor, UI, IO, `document` or `window` use inside `render()` or its helpers. (GO-10) How S2 gave the raycaster `Editor` and `IO` (2026-12-20): the plugin stops wrapping the joined sections in a function, so they run at module scope, and ends the joined text with `export { Editor, IO };`. `src/editor/raycaster.js` imports those two names from `./entry`. The cycle is allowed because the raycaster uses them only at call time. Each later peel adds the names it needs to `JOINED_EXPORTS` in `scripts/vite-sections.mjs`. |
| S3 | `refactor/peel-io` | `legacy/08-io.js` | `src/editor/io.js` | Move the last lines (the `window.Gridwalk = { ... }` statement and the block that calls `start`) into `src/editor/main.js`, unchanged. The allow-file for M1 has listed this move since F1; do not edit it. How S3 did it (2026-12-20): `index.html` loads `src/editor/main.js` (not `entry.js`), because a module's imports run before its body, so a `main.js` that `entry.js` imported would run first. `main.js` imports `./io` first, `io.js` imports `./entry` before `./raycaster`, and the bodies then run Render2D, Raycaster, Editor and UI, IO, `main.js`. `tests/index-html.test.ts` walks the import lines and checks that order. `./entry` exports `IO` again (imported from `./io`), so `raycaster.js` is unchanged and dependency-cruiser sees no cycle. The plugin cuts nothing; `07-ui.js` ends with the `})();` that closes `UI`. |
| S4 | `refactor/peel-ui` | `legacy/07-ui.js` | `src/editor/ui.js` | The largest file. It adds a `message` listener to `window` at load; that stays as it is. The Bird's-eye path constant (`legacy/07-ui.js:1646`) does not change before the UI section is moved and typed, so S4 needs no allowed difference. BE1 keeps the old path working through its redirect page. (GO-19, V-2) |
| S5 | `refactor/peel-editor` | `legacy/03-editor.js` | `src/editor/editor.js` | It holds `Bus`, `TOOLS` and `Editor`, and calls `History.onApply` at load. Nothing is joined after this. It lists `e2e/editor-hover-card.cjs` and `e2e/editor-menu.cjs` among its files, which read `legacy/03-editor.js` (X-10, readers of `legacy/` paths). |
| S6 | `chore/legacy-gone` | - | - | Delete `scripts/vite-sections.mjs` and the empty `legacy/` folder. `src/editor/main.js` imports the modules directly. |

## Brief text

- GOAL: One section stops being joined text and becomes an ES module. The program is otherwise identical.
- WHY: The editor is nine sections that share one scope. This stage gives each section its own file with named imports, one at a time, so a failure points at one move.
- WHAT TO DO:
  1. `git mv` the file.
  2. Add import lines at the top for every name the file uses from another module or from the joined remainder. Add one `export { ... }` line at the bottom for the names other files use. Write each import path with no file extension.
  3. Change nothing between those lines.
  4. Remove the file from the plugin's list, and add its exports to what the joined module imports.
  5. Shorten the `STILL_JOINED` list of joined sections in `tests/section-deps.test.ts` by one.
  6. Edit the readers of the path that moved: `.claude/skills/add-content/SKILL.md` in every peel, the readers named in the item's row, and every live document that names the old path (for example, `docs/FIRST-PERSON.md` names `legacy/05-raycaster.js`, which S2 moves). History records stay. (GO-11, readers)
- RULES: Import every name explicitly. `History` is a browser global as well as a section, so a missing import would not fail at load; M2 exists to catch it. Do not turn a call-time reference into a load-time one. Do not reorder anything.
- ALREADY RULED OUT: Breaking the four cycles (Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO). They are used at call time only, and ES modules allow that. Splitting a section while moving it; that is stage R1.9.
- FALLBACK, to use once and only if a load-order error appears: each module exports an `init` function holding its load-time statements, and `main.js` calls them in today's order. Report it under `deviations`.
- PROOFS: M1 for the moved file. M2 for every module. P1 to P7. Also check in the browser that `Object.keys(window.Gridwalk)` still lists the same nine names.

## Gates

- After each pull request: M1, M2 and every proof.
- After S6: `git ls-files legacy` prints nothing.
- S6 will return `VERDICT: ask JP`, because it deletes a file. Stage R1.6 can start on the core files meanwhile, since S6 touches none of them.

## Budget

Twelve agents across six invocations. Six to nine hours.
