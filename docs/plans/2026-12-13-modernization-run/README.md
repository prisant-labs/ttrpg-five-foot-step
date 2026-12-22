# Modernization run: supporting files

These files support [the modernization run plan](../2026-12-13-modernization-run.md). Run 1 of the plan shipped as version 0.7.0 on 2026-12-21, and these files are its record. Run 3 (the desktop app, #308) is not approved, and nothing for it is scheduled.

| File | What it is | Who reads it |
|---|---|---|
| [START-HERE.md](START-HERE.md) | How to start, continue or resume the run: a short list to check first, and prompts to paste | The owner |
| [proofs.md](proofs.md) | Every proof the plan names: its command, what a pass looks like and what it cannot see | The orchestrator and every verifying agent |
| [state.md](state.md) | The template for the run's state file, the fixed report shape and the reporting commitments | The orchestrator |
| [owner-setup-checklist.md](../2026-12-18-accounts/owner-setup-checklist.md) | What only the owner can set up before Run 2, step by step. Step 0, the editor's address, is best done before Run 1 is released. | The owner |
| [backlog-rows.md](backlog-rows.md) | New backlog rows with their place in the order, and changes to existing rows | The owner, then stage R1.0 (start line) |
| [issues/tracking.md](issues/tracking.md) | The draft tracking issue | The owner, then stage R1.0 |
| [issues/run-1.md](issues/run-1.md), [run-2.md](../2026-12-18-accounts/issues/run-2.md), [run-3.md](issues/run-3.md) | Draft sub-issues, one per stage | The owner, then stage R1.0 |
| [workflows/README.md](workflows/README.md) | The shared workflow shapes, the brief template and the routing rules | The orchestrator |
| `workflows/r1-*.md`, `r2-*.md`, `r3-*.md` | One workflow outline per stage | The orchestrator |
| [tools/loadtime-audit.mjs](tools/loadtime-audit.mjs) | The script that measured which sections use each other at load time | Stage R1.0, and stage R1.1 (groundwork), which turns it into a test |
| [tools/loadtime-audit.golden.txt](tools/loadtime-audit.golden.txt) | The four lines the script prints with `--gate`, as measured at `827eb4e` on 2026-12-14. The load-order gate is equality with this file. | Stage R1.0 and stage R1.1 |

## Rules for these files

- The Run 1 drafts were posted: tracking issue #203 (modernization run) and its sub-issues exist. No sub-issue is created from the Run 3 or accounts drafts until the owner approves that plan. Issues #308 (desktop app) and #307 (accounts) are proposed records and start nothing.
- The live state file is a copy under `_local/runs/`. It is never committed.
- `tools/loadtime-audit.mjs` is a measuring tool for the plan. It is not product code and nothing imports it. It reads the deleted `legacy/` folder, so it no longer runs. The live load-order gate is `tests/section-deps/golden.txt`, which `tests/section-deps.test.ts` reads. Change that file only in a pull request that says why the load order changed.
- A stage outline that disagrees with the plan loses. Fix the outline and say so in the short report.
