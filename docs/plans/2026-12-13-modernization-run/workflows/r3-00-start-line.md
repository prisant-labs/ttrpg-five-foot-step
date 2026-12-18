# R3.0 (start line): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.0](../../2026-12-13-modernization-run.md#r30-start-line), and section 2.4. Shared rules: [README.md](README.md).

This is the re-plan gate for Run 3. The shell choice rests on a trial made at the start of Run 1 and on what the owner saw on the Mac.

## Shape

One scout, then the orchestrator's gate. One invocation.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | Compare the plan with the code and with the trial's report |

## Brief text

**Scout.**
- GOAL: Facts Run 3 depends on.
- WHAT TO DO:
  1. Read `docs/research/<date>-modernization-spike.md`. List the result of each S-D criterion and the judge's recommendation.
  2. Read `src/platform/types.ts` and `tests/platform-contract.ts`. List every method, and mark the ones the trial showed to be hard on the desktop.
  3. Report whether `src/cloud/` exists on `main`, and whether sign-in shipped. That decides the second half of stage R3.6.
  4. Report the current stable versions of the chosen shell and its plugins from their documentation, through Context7, and the licence of each from its own licence file.
  5. Run `rustc --version` and `cargo --version` if the shell is Tauri.
- WHAT TO RETURN: One short paragraph per item.

## The orchestrator's gate

1. The owner's answer to OD-2 (shell choice) is quoted in the state file. Without it, stop.
2. The owner's answer to OD-11 (identifier and scheme) is quoted. Without it, stop. These two names cannot change after the first build that anyone installs.
3. Record OD-3 (auto-update), OD-4 (signing budget) and OD-10 (map file extension). Each has a default in the plan; a missing answer takes the default, and the short report says so.
4. If the owner's Mac check of the trial build was never done, ask for it now. It takes five minutes and it decides the shell.
5. If the shell is Electron, replace `src-tauri/` with `desktop/` in every outline of this run, and replace the WebdriverIO smoke test with Playwright's Electron support.
6. If section 2.4 needs more than corrections, stop and report.

## Budget

One agent. One to two hours.
