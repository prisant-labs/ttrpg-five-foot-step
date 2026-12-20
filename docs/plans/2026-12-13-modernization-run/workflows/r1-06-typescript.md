# R1.6 (TypeScript): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected after the spike on 2026-12-19.** Spike criterion S-B9 failed as it was run, but not on the import convention: an import with no file extension still resolved after its target was renamed to `.ts`. It failed for two other reasons, which change T0 and the rules below. With `allowJs` off, a typed `.ts` file cannot import an untyped `.js` neighbour (TS7016). With `allowJs` on, one stale `@ts-expect-error` in a test becomes an error (TS2578). The results are in [the spike report](../../../research/2026-12-19-modernization-spike.md).

> **Corrected at the go on 2026-12-19.** Rows GO-10 and GO-12 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.6](../../2026-12-13-modernization-run.md#r16-typescript-file-by-file-types-only). Shared rules: [README.md](README.md).

## Shape

- T0: one designer, then one checker. One invocation.
- T1 to T10: Shape A, one file per item. Core files (T1 to T4) and editor files (T5 to T10) share no file, so one invocation may hold one core item and one editor item. The implementers do not write `types-ledger.json` or `findings.md`. Each returns its entries, and the orchestrator writes both files, so two items never edit them at once.
- T11: Shape A, one item.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Designer | opus | high | 1 | T0: the shared types and the compiler options |
| Checker | sonnet | medium | 1 | T0: does every member another file calls appear in the interfaces? |
| Implementer | sonnet | medium | 11 | One per file, and T11 |
| Verifier | haiku | low | 11 | M3 and the proofs |
| Reviewer | sonnet | high | 3 | `ui`, `render2d` and `raycaster`: grade the types against the rubric below |

## Items

| Id | Branch | File | Note |
|---|---|---|---|
| T0 | `types/shared-surface` | `src/core/types.ts`, `src/editor/types.ts`, `tsconfig.json`, `tests/backlog-page.test.ts` | No runtime file changes. The test file loses only its stale `@ts-expect-error` line. |
| T1 | `types/history` | `src/core/history.js` to `.ts` | The pilot: 109 lines. Settle the conventions here. |
| T2 | `types/library` | `src/core/library.js` | |
| T3 | `types/model` | `src/core/model.js` | Closes #53 (convert 01-model.js to TypeScript). |
| T4 | `types/generators` | `src/core/generators.js` | The seeded stream must stay exactly as it is. |
| T5 | `types/io` | `src/editor/io.js` | |
| T6 | `types/render2d` | `src/editor/render2d.js` | Large. |
| T7 | `types/raycaster` | `src/editor/raycaster.js` | Large. Add no new Editor, UI, IO, `document` or `window` use inside `render()` and its helpers (GO-10, the `render()` rule). |
| T8 | `types/editor` | `src/editor/editor.js` | |
| T9 | `types/ui` | `src/editor/ui.js` | The largest. |
| T10 | `types/main` | `src/editor/main.js` | |
| T11 | `types/complete` | `src/core/index.ts`, `src/core/nav.ts`, `tsconfig.json`, `tests/backlog-page.test.ts` | Delete `src/core/gridwalk-core.js` and `src/core/gridwalk-core.d.ts`. `index.ts` re-exports the four modules, `types.ts` and `nav`. `nav.ts` imports from `./model` and `./types`. The two import lines in `tests/door-window-types.test.ts` that name `gridwalk-core` name `../src/core`. Turn `allowJs` off. Put back, above the import of `../scripts/backlog-page.mjs` in `tests/backlog-page.test.ts`, the line `// @ts-expect-error TS7016: no declaration file for the .mjs script, by design.` that T0 deleted, because with `allowJs` off that import has no types again. Total the ledger. No test assertion changes. (review of the spike report, 2026-12-19) Point `scripts/gen-ab.mjs` at the TypeScript entry after it deletes `src/core/gridwalk-core.js` (X-3, `gen-ab` per layout). |

## Brief text

**Designer, T0.**
- GOAL: Types that let each file be converted on its own. `src/core/types.ts` holds the map, the ops and the table shapes, starting from `src/core/gridwalk-core.d.ts`, so every name the tests use keeps its type. `src/editor/types.ts` holds one interface per editor object (`Editor`, `Render2D`, `Raycaster`, `UI`, `IO`, `Bus`) with every member that another file calls.
- WHAT TO DO: List the cross-file members from the code itself. `tests/section-deps.test.ts` and the audit tool give the pairs. Set `erasableSyntaxOnly: true`. Set `allowJs: true` for the transition. In the same pull request, delete the `// @ts-expect-error TS7016` line above the import of `../scripts/backlog-page.mjs` in `tests/backlog-page.test.ts`. With `allowJs` on, that import type-checks, so the unused directive fails with TS2578. (spike, 2026-12-19: S-B9 and S-B10) Confirm that `npm run typecheck` still reads `gridwalk-core.d.ts` and not the hand-written `gridwalk-core.js` beside it; spike criterion S-B10 tested this. Turn `noUnusedLocals` and `noUnusedParameters` off for `src/core` and `src/editor`, with a comment that names the backlog row that turns them back on.
- RULES: Describe the code as it is. Do not design a better API.

**Implementer, T1 to T10.**
- GOAL: `<file>.js` becomes `<file>.ts` and type-checks under `strict`. With the types stripped, it is the same program.
- WHAT TO DO: `git mv` the file. Add types.
- RULES:
  1. Add types only: annotations, `interface`, `type`, `import type`, `as`, `satisfies`, generics and `!`.
  2. No renames, no reordering, no deleted code, no new runtime checks, no changed literals.
  3. Where a type will not fit, use `// @ts-expect-error <reason>` or a named `any`, and return an entry for `types-ledger.json`.
  4. A real bug is returned under `findings`, with file, line and a one-line description. Do not fix it.
  5. No `enum`, no `namespace`, no parameter properties. The compiler option enforces this.
  6. Change no other file. Importers name this file with no extension, so the rename needs no edit elsewhere. The one exception is T10: the script tag in `index.html` names `main.ts`.
  7. Leave `allowJs` on. T0 turns it on and T11 turns it off. With it off, a typed `.ts` file that imports an untyped `.js` neighbour fails with TS7016, so no conversion may run that way. (spike, 2026-12-19: S-B9)
- ALREADY RULED OUT: JSDoc types in `.js` files. A looser `strict`. Fixing code so that it types cleanly.
- PROOFS: M3 for the file. P1 to P7. State the file's count of `any` and `@ts-expect-error`.

**Reviewer rubric, for the three largest files.** Are the cross-file members typed through the shared interfaces? Is `any` confined to places the ledger explains? Are DOM types precise enough to catch a wrong element kind? Could a wrong object id or terrain id compile? Return at most ten findings, most useful first.

## Gates

- M3 passes for every file. A failure that the allow-file does not explain blocks the merge.
- dependency-cruiser's `js-not-to-ts` rule stays off, or reports without failing, until T11. T1 to T10 leave `.js` files that import renamed `.ts` files on purpose, and the rule bans every such import. T11 may make it a failing check. (spike, 2026-12-19: S-B12)
- More than 40 suppressions in one file: stop that file. One Opus agent proposes a typing approach for it. Retry once with that approach.
- T11 will return `VERDICT: ask JP`, because it deletes two files. Stage R1.7 starts while it waits.
- After T11 merges, one pull request removes `open-pull-requests-limit: 0` from `.github/dependabot.yml`. That ends the Dependabot pause (CI-3). (GO-12, the end of the pause)
- T11 merges only after F4 (retire the React files) has merged. Until F4, the React files are type-checked and read their types through `src/core/index.ts`.
- When T10 has merged, the orchestrator opens a one-line pull request that sets `scripts/fp-ab.baseline` back to the word `main`. That ends the freeze and the content pause, and the short report tells the owner so. It does not wait for T11.

## Checkpoint

After T11, read the spend with the session-report skill. Record the three measures of section 4c in the state file: Opus agents launched, Opus and advisor dollars, and advisor calls outside the named roles. (GO-12)

## Budget

About 27 agents across about eight invocations. Twelve to twenty hours.
