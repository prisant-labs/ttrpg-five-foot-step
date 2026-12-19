# R1.5 (peel sections): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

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
| S1 | `refactor/peel-render2d` | `legacy/04-render2d.js` | `src/editor/render2d.js` | It uses only the core. |
| S2 | `refactor/peel-raycaster` | `legacy/05-raycaster.js` | `src/editor/raycaster.js` | Line 375 reads `Render2D.kit` at load. It imports `Editor` and `IO` from the joined remainder for use at call time. |
| S3 | `refactor/peel-io` | `legacy/08-io.js` | `src/editor/io.js` | Move the last lines (the `window.Gridwalk = { ... }` statement and the block that calls `start`) into `src/editor/main.js`, unchanged. The allow-file for M1 has listed this move since F1; do not edit it. |
| S4 | `refactor/peel-ui` | `legacy/07-ui.js` | `src/editor/ui.js` | The largest file. It adds a `message` listener to `window` at load; that stays as it is. |
| S5 | `refactor/peel-editor` | `legacy/03-editor.js` | `src/editor/editor.js` | It holds `Bus`, `TOOLS` and `Editor`, and calls `History.onApply` at load. Nothing is joined after this. |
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
