# R1.0 (start line): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R1.0](../../2026-12-13-modernization-run.md#r10-start-line). Shared rules: [README.md](README.md).

## Shape

No pipeline. Three agents in parallel, then the orchestrator. One invocation.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | Re-measure the starting table and re-run the load-order script |
| Writer | sonnet | medium | 1 | Draft the documents pull request |
| Reference checker | sonnet | medium | 1 | Test the outlines of the approved stages against the code as it now is |

## Brief text

**Scout.**
- GOAL: Re-measure every row of the "Starting state" table in `docs/plans/2026-12-13-modernization-run.md` at the current `main`, and report each value beside the plan's value.
- WHAT TO DO: Run the command each row names. Run `node docs/plans/2026-12-13-modernization-run/tools/loadtime-audit.mjs <absolute repo root> --gate` and return its four lines exactly. Compare them with `docs/plans/2026-12-13-modernization-run/tools/loadtime-audit.golden.txt`, and say "same" or show the difference. Open the built editor in Playwright's own Chromium and report the number of entries `Gridwalk.IO.selfCheck()` returns. List the open pull requests that touch `legacy/` or `prototypes/spike3d/`. Report whether issue #103 is closed.
- FILES YOU MAY CHANGE: none.
- WHAT TO RETURN: one line per row (fact, plan value, measured value, same or different), the four gate lines and the comparison, the self-check count, the open pull requests, the state of #103. Under 60 lines.

**Writer.**
- GOAL: One documents-only branch that records the owner's decisions of 2026-12-13 and adds the backlog rows.
- FILES YOU MAY CHANGE: `docs/TRANSITION.md`, `docs/BACKLOG.md`, `docs/plans/README.md`.
- WHAT TO DO: Add a section "Settled on 2026-12-13" to `docs/TRANSITION.md`, using the next free decision numbers, from the tables "Decided by the owner on 2026-12-13" and "Decided by the owner on 2026-12-14" in the plan. Apply `docs/plans/2026-12-13-modernization-run/backlog-rows.md` to `docs/BACKLOG.md`, with the next free row numbers. In `docs/plans/README.md`, mark the plan's row with how far the owner's approval reaches; the orchestrator gives you the quoted approval.
- RULES: Record a decision only if the plan's table lists it as decided by the owner. Do not record OD-1 (run shape) or any other open decision as settled. Follow the project's writing rules: full sentences, reference ids with a short handle.
- PROOFS: `npm test` passes (the backlog page test reads `docs/BACKLOG.md`).

**Reference checker.**
- GOAL: Find every path, command, script name and quoted line in the outlines of the approved stages that no longer matches the repository.
- WHY: The plan was checked on 2026-12-13 against commit `66fbcdc`. The run may start much later, and content work has moved the code since.
- FILES YOU MAY CHANGE: none.
- WHAT TO DO: Read whole the outlines of the approved stages, `workflows/README.md` and `proofs.md`. Test each path against the file system, each `npm run` name against `package.json`, and each quoted line against its file.
- WHAT TO RETURN: One line per mismatch: the outline, the line, the reference, and what is there now. Under 60 lines.

## The orchestrator's own steps

1. Quote the owner's approval in the state file, with how far it reaches: the first slice (R1.0 to R1.2), or more. Without it, stop.
2. If #103 (art and content run) is open, stop, unless the owner's override is quoted in the state file.
3. Check that the plan, `docs/learn/editor-structure/` and `docs/research/2026-12-13-threejs-addons.md` with its folder are committed. If the plan is not, stop and tell the owner: an agent in a worktree cannot read an uncommitted plan.
4. Run `npm run check`, `npm run e2e` and `npm run fp-ab` on the untouched start commit.
5. Create the label `run: modernization-2026-12`. Create the tracking issue from `issues/`, and the sub-issues for the approved stages only.
6. Copy `state.md` to `_local/runs/<date>-modernization/state.md`. Record `<start-sha>`, the decision numbers actually used, the self-check count, and how far the approval reaches.
7. Correct each outline line the reference checker reported, in the documents pull request, before its stage starts.

## Gates

- The four gate lines equal the golden file. A different line means the load order the conversion relies on has changed: stop for a re-plan. The gate leaves out load-time references from an application section into the core, which content work adds often and which cannot break the conversion.
- Every proof passes on the untouched start commit.

## Budget

Three agents. One to two hours.
