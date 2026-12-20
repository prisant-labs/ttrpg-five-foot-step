# R1.9 (splits): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-10, GO-14, GO-15 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.9](../../2026-12-13-modernization-run.md#r19-splits-cut-the-largest-modules-at-pure-seams). Shared rules: [README.md](README.md).

The pull request ids X1 to X8 here are not the amendment rows X-1 to X-10 of [the amendments](amendments-2026-12-18.md). (GO-15)

This stage is optional and bounded. The orchestrator decides at the end of stage R1.7 (platform layer) how many of the six pull requests to run, from the budget left. The default is the first three. X7 and X8 are required and run whatever the budget, unlike X1 to X6.

## Shape

Shape A, one pull request per invocation. A scout runs once first.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | For each candidate seam, report whether it is pure |
| Implementer | sonnet | medium | up to 8 | One per pull request |
| Verifier | haiku | low | up to 8 | The moved-lines check and the proofs |

## Items, in order

| Id | Branch | Cut | Out of | Into |
|---|---|---|---|---|
| X1 | `refactor/split-catalog` | The object catalog table | `src/core/model.ts` | `src/core/tables/catalog.ts` |
| X2 | `refactor/split-terrains-settings` | The terrain and setting tables | `src/core/model.ts` | `src/core/tables/terrains.ts`, `settings.ts` |
| X3 | `refactor/split-icons` | The icon table | `src/editor/render2d.ts` | `src/editor/icons.ts` |
| X4 | `refactor/split-sprites` | The sprite table | `src/editor/raycaster.ts` | `src/editor/sprites.ts` |
| X5 | `refactor/split-textures` | The texture drawing functions | `src/editor/raycaster.ts` | `src/editor/textures.ts` |
| X6 | `refactor/split-dialogs` | The dialogs | `src/editor/ui.ts` | `src/editor/dialogs.ts` |
| X7 | `refactor/split-render` | `render()` and its helpers. Required. Under the moved-lines proof, with the lint rule of the plan's bin 3 (first person in a Web Worker): the new module imports nothing from the Editor, UI or IO sections and uses no `document` or `window`. (GO-10) | `src/editor/raycaster.ts` | Its own module in `src/editor/` |
| X8 | `refactor/birdseye-path` | The one-line change of the Bird's-eye path constant, with a test that the editor opens Bird's-eye at the new path. Required. It may start once the UI section is typed (R1.6). (GO-14) | `src/editor/ui.ts` | The new Bird's-eye page path |

## Brief text

**Scout.**
- GOAL: For each of the seven cuts, X1 to X7, say whether it is a pure seam. X8 is a one-line change, not a cut, so the scout skips it.
- A PURE SEAM is a table or a set of stateless helpers. The code to be moved reads no variable that the rest of the file writes, and the rest of the file reads the moved code only through names that can be imported. Moving it does not change the order in which anything runs at load.
- WHAT TO RETURN: Per cut: pure or not; if not, the variable or the load-order fact that makes it impure, with its line.

**Implementer.**
- GOAL: Move one table or one set of helpers into its own file. The program is otherwise identical.
- RULES: Move lines; do not edit them. The icons and sprites use the shading kit and the design grid `T`; import them, do not copy them. Update `.claude/skills/add-content/SKILL.md` and the "Adding content" table in `docs/ROADMAP.md` to name the new file.
- ALREADY RULED OUT: Any cut among X1 to X6 that the scout marked impure. Reorganizing a table while moving it.
- FOR THE FIRST SPLIT THAT RUNS: First add the moved-lines mode to `scripts/check-move.mjs`, with a unit test that plants one edited line and sees the check fail. The proof compares the order of the moved lines. One planted case reorders two initialisations and must fail (V-5, order of moved lines). (GO-19)
- PROOFS: The moved-lines check: every non-import line of the new file appears in the old file at `main`, and the old file lost exactly those lines. P1 to P7. P4 matters most here: the self-check still finds an icon and a sprite for every object.
- FOR X8 (the Bird's-eye path): it moves nothing, so the moved-lines check does not apply. GOAL: the one line in `src/editor/ui.ts` that names the Bird's-eye page names the new page, and the redirect at `prototypes/spike3d/index.html` is no longer needed by the editor. PROOFS: a browser test opens Bird's-eye from the editor, sees the map arrive and sees the close message return; P1 to P7.

## Gates

- An impure seam among X1 to X6 is skipped. It becomes a line in "Findings to file later", under backlog row "Remaining module splits".
- X7 is required. If the scout finds its seam impure, the stage stops for the orchestrator before X7 starts, and the report names each Editor, UI, IO, `document` or `window` use that crosses the seam.
- The stage ends when X7 and X8 have merged and X1 to X6 have run as far as the budget set at the end of R1.7 allows.

## Budget

Up to seventeen agents: thirteen for the scout and X1 to X6, and four more for X7 and X8. Four to eight hours for the first thirteen.
