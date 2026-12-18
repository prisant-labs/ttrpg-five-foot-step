# R1.9 (splits): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R1.9](../../2026-12-13-modernization-run.md#r19-splits-cut-the-largest-modules-at-pure-seams). Shared rules: [README.md](README.md).

This stage is optional and bounded. The orchestrator decides at the end of stage R1.7 (platform layer) how many of the six pull requests to run, from the budget left. The default is the first three.

## Shape

Shape A, one pull request per invocation. A scout runs once first.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | For each candidate seam, report whether it is pure |
| Implementer | sonnet | medium | up to 6 | One per pull request |
| Verifier | haiku | low | up to 6 | The moved-lines check and the proofs |

## Items, in order

| Id | Branch | Cut | Out of | Into |
|---|---|---|---|---|
| X1 | `refactor/split-catalog` | The object catalog table | `src/core/model.ts` | `src/core/tables/catalog.ts` |
| X2 | `refactor/split-terrains-settings` | The terrain and setting tables | `src/core/model.ts` | `src/core/tables/terrains.ts`, `settings.ts` |
| X3 | `refactor/split-icons` | The icon table | `src/editor/render2d.ts` | `src/editor/icons.ts` |
| X4 | `refactor/split-sprites` | The sprite table | `src/editor/raycaster.ts` | `src/editor/sprites.ts` |
| X5 | `refactor/split-textures` | The texture drawing functions | `src/editor/raycaster.ts` | `src/editor/textures.ts` |
| X6 | `refactor/split-dialogs` | The dialogs | `src/editor/ui.ts` | `src/editor/dialogs.ts` |

## Brief text

**Scout.**
- GOAL: For each of the six cuts, say whether it is a pure seam.
- A PURE SEAM is a table or a set of stateless helpers. The code to be moved reads no variable that the rest of the file writes, and the rest of the file reads the moved code only through names that can be imported. Moving it does not change the order in which anything runs at load.
- WHAT TO RETURN: Per cut: pure or not; if not, the variable or the load-order fact that makes it impure, with its line.

**Implementer.**
- GOAL: Move one table or one set of helpers into its own file. The program is otherwise identical.
- RULES: Move lines; do not edit them. The icons and sprites use the shading kit and the design grid `T`; import them, do not copy them. Update `.claude/skills/add-content/SKILL.md` and the "Adding content" table in `docs/ROADMAP.md` to name the new file.
- ALREADY RULED OUT: Any cut the scout marked impure. Reorganizing a table while moving it.
- FOR X1 ONLY: First add the moved-lines mode to `scripts/check-move.mjs`, with a unit test that plants one edited line and sees the check fail.
- PROOFS: The moved-lines check: every non-import line of the new file appears in the old file at `main`, and the old file lost exactly those lines. P1 to P7. P4 matters most here: the self-check still finds an icon and a sprite for every object.

## Gates

- An impure seam is skipped. It becomes a line in "Findings to file later", under backlog row "Remaining module splits".
- The stage ends after six pull requests, or when the budget set at the end of R1.7 is spent.

## Budget

Up to thirteen agents. Four to eight hours.
