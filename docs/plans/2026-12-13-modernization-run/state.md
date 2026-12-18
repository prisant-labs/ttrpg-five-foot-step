# Run state: template and reporting commitments

> **Amended on 2026-12-18.** Read [the amendments](workflows/amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

This is the template for the state file of [the modernization run](../2026-12-13-modernization-run.md). At stage R1.0 (start line) the orchestrator copies it to `_local/runs/<date>-modernization/state.md`. The copy is the live file. It is never committed. The orchestrator re-reads it after every context reset, before doing anything else.

## Reporting commitments

The run keeps these six promises to the owner.

1. **A short report** in the fixed shape below, at every workflow finish, every merge and every lane stop.
2. **A progress page**, `_local/release-notes/modernization-progress.html`, rebuilt at the end of every stage, with before and after pictures wherever something is visible.
3. **A release document** per run, `docs/releases/v<version>.md`, covering what the DM gains and what the codebase gains.
4. **A session report** per run: `_local/runs/<date>-modernization/run-report.md`, written as the run goes, and the session-report skill's page.
5. **A merge list** in each run's final message: every merge, its pull request and its undo tag.
6. **A go or no-go report** at the stop after stage R1.2 (spike): `_local/runs/<date>-modernization/go-no-go.html`, holding what section 7 of the plan lists. Then the run waits.

## The short report

Keep it to these lines. Leave a line out only when it has nothing to say.

```
[<stage id> (<stage handle>) | lane <letter> | <date and time>]
Event: <workflow finished | merged | lane stopped>: <pull request title, with its link>
Proofs: tests <pass/fail> · fingerprints <unchanged/changed> · fp-ab <n identical, n different> · screenshots <n of 16> · self-check <n of the recorded count> · size <bytes> (<change>)
Extra proofs: <M1, M2, M3, B1 or B2 results, when the stage uses them>
Undo point: <tag>
Next: <the next pull request or stage>
Blocked: <what, and why; or "nothing">
Waiting for the owner: <each ask, with its link; or "nothing">
Progress: <percent of the approved stages done> · <hours so far> of <forecast> · <new tokens so far> of <forecast>
Spend so far: <agents by model> · frontier share <percent>
```

## The state file

### Fixed at the start line

| Field | Value |
|---|---|
| Run | 1 or 3 |
| Start date | |
| `<start-sha>` | |
| The owner's approval, quoted, and how far it reaches | The first slice (R1.0 to R1.2), or more |
| `<baseline>` (written by F1 at the go) | |
| Self-check entry count at `<start-sha>` | |
| The audit's gate lines equal the golden file | |
| Tracking issue | |
| The owner's override, if #103 (art and content run) was still open | Quoted, or "none" |
| Decision numbers actually used in `docs/TRANSITION.md` | |

### The starting table, re-measured

Copy the starting-state table from the plan. Add a column for the value measured at `<start-sha>`. Mark every row that differs.

### Open decisions

| Decision | Answer | Date | Quoted from |
|---|---|---|---|
| OD-1 (run shape) | | | |
| OD-2 (shell choice) | | | |
| OD-12 (one-file copy) | | | |
| OD-16 (the editor's address) | | | |
| OD-18 (content pause) | | | |
| OD-19 (go or no-go) | | | |
| The others, as they are answered | | | |

### Stages

One row per stage. Update it at every merge.

| Stage | Status | Pull requests merged | Undo tags | Notes |
|---|---|---|---|---|
| R1.0 (start line) | | | | |
| R1.1 (groundwork) | | | | |
| R1.2 (spike) | | | | |
| The go or no-go stop | | | | The report's path, then the owner's answer, quoted |
| R1.3 (the flip) | | | | |
| R1.4 (core first) | | | | |
| R1.5 (peel sections) | | | | |
| R1.6 (TypeScript) | | | | |
| R1.7 (platform layer) | | | | |
| R1.8 (Bird's-eye) | | | | |
| R1.9 (splits) | | | | |
| R1.10 (CI guards) | | | | |
| R1.11 (documents and release) | | | | |

### Lanes

| Lane | Working on | Worktree | Holds the `package.json` turn? |
|---|---|---|---|
| A, editor | | | |
| B, Bird's-eye | | | |
| C, tooling | | | |

### Waiting for the owner

| Ask | Since | Link | What it holds up | What continues meanwhile |
|---|---|---|---|---|

### Gates that failed

| Stage | Gate | First failure | Retry, one tier up | Result |
|---|---|---|---|---|

### Spend

| Checkpoint | Agents by model | Tokens | Frontier share | Action taken |
|---|---|---|---|---|
| After R1.1 (groundwork): calibration | | | | Re-forecast the run |
| At the stop after R1.2 (spike) | | | | The go or no-go report |
| Before R1.6 (TypeScript), the largest stage | | | | Re-forecast. Stop and ask if spend is above the forecast's high end. |
| After R1.6 (TypeScript) | | | | |
| End of run | | | | |

### Findings to file later

Type findings from stage R1.6, skipped seams from stage R1.9, and anything else a conversion found and did not fix.

| Found in | What | Filed as |
|---|---|---|

### Merges

| Pull request | Title | Merged at | Undo tag |
|---|---|---|---|
