# Start here: the modernization run

This file is how to start the modernization run, or pick it up again. It holds pointers and prompts only. Every number, estimate and rule lives in [the plan](../2026-12-13-modernization-run.md), so nothing here can drift out of step with it.

**As of 2026-12-22:** Run 1 (web modernization) is finished. The owner gave the go on 2026-12-19, and Run 1 shipped as version 0.7.0 on 2026-12-21. Its tracking issue is #203 (modernization run). Run 3 (the desktop app, #308) and the accounts plan (#307) are not approved. Do not paste prompts 0 to 3 for Run 1: the plans are already in docs/plans/ and the run is done. They stay here as the record of how Run 1 was started.

**Where these files are.** They were written under `_local/research/2026-12-modernization-and-accounts/` on the owner's PC. Git ignores that folder, and agents that work in their own worktrees cannot see it. Prompt 1 therefore begins by moving the plans into `docs/plans/` in one documents-only pull request. That step is called the promotion. Prompt 0 does the promotion and nothing else.

## How to tell where the run is

**Run 1 is finished, so do not act on this list.** The state file and the tracking issue still exist, and they record a finished run. Do not use prompt 1 to start Run 1 or prompt 3 to resume it. The list stays as the record of how a session told a new run from a started one.

1. **The live state file**, `_local/runs/<date>-modernization/state.md`. If it exists, the run has started on this PC. Use prompt 3.
2. **The tracking issue.** Search the repository's issues for the label `run: modernization-2026-12`. If the label or the issue exists, the run has started on some PC. Use prompt 3. It stops and asks you if it finds no live state file on this PC.
3. **The accounts plan in the repository**, `docs/plans/2026-12-18-accounts.md`. If it exists, the promotion is done and nothing else has started. Use prompt 1; it skips the promotion.
4. **None of the three.** Nothing has started. Use prompt 1.

## Before you paste a prompt

1. **You have read six parts of the plan.** They are "Outcome", section 1 (before and after), [section 4c (the forecast)](../2026-12-13-modernization-run.md#4c-forecast-rebuilt-from-measurements-on-2026-12-18), [the go or no-go stop](../2026-12-13-modernization-run.md#the-go-or-no-go-stop-after-r12), "What only the owner can check" in [section 5.3 (CI as measured)](../2026-12-13-modernization-run.md#53-ci-as-measured-on-2026-12-18-and-what-the-run-does-about-it) and section 6 (decisions and costs).
2. **You have looked at the organization's Actions usage** on GitHub's billing page. Section 5.3 says why.
3. **The session runs Opus**, in this repository's folder on this PC. The plan was written for Opus as the orchestrator. The promotion needs this PC, because the files are in `_local/`.
4. **No other session is merging into this repository**, or you have said so in the prompt.

## What a session reads before it acts

Prompts 1, 2 and 3 point here. A session reads these whole, in this order, before it starts or continues any stage.

1. In [the plan](../2026-12-13-modernization-run.md): "Ground rules", "Starting state, re-measured on 2026-12-18" with its three tables of corrections, additions and assigned findings, "The load-order measurement", section 4.1 (rules every stage follows), section 4b (orchestration), section 4c (the forecast and the cost rules), section 5.3 (CI as measured), section 5b (tooling and packages) and section 7 (tracking and reporting).
2. In the plan: each stage that is about to run, and "The go or no-go stop (after R1.2)".
3. [workflows/README.md](workflows/README.md): the rules of the run and the shape of a brief, with the rules added on 2026-12-18 at its end. Beside it, `amendments-2026-12-18.md`, which the promotion writes: it binds every outline.
4. [proofs.md](proofs.md): every proof and its command.
5. [state.md](state.md): the template of the live state file, and the reporting promises.
6. The outline in [workflows/](workflows/README.md) for each stage that is about to run.
7. The reference check of 2026-12-18, if it is still on this PC: `_local/research/2026-12-modernization-and-accounts/modernization/checks/reference-check.md`. It lists what in the outlines was stale on that day. The amendments file carries the items that would stop an agent. Stage R1.0 (start line) fixes the rest or records why not.
8. When the run is under way: the live state file under `_local/runs/`, then the tracking issue.

## What the run does first, and where it stops

The run starts with a **first slice** of three stages: R1.0 (start line), R1.1 (groundwork) and R1.2 (spike). Then it stops and brings you a go or no-go report with measured costs. You decided this on 2026-12-14. Nothing past R1.2 starts without your answer.

The first slice is built to stand alone. If you answer "no", the repository keeps better tests, and nothing needs undoing.

## Prompt 0: promote the plans and stop

Use this if you want the plans in the repository without starting the run. It is optional. Prompt 1 does the same promotion first.

```text
Promote the split modernization and accounts plans into docs/plans/. Do nothing else. Do not start any stage of the modernization run.

My approval: I approve moving the split plans into docs/plans/ in one documents-only pull request. I approve nothing else. Neither plan is approved to start. Commit the accounts plan marked as proposed.

If docs/plans/2026-12-18-accounts.md already exists on main, tell me the promotion is done and stop.

Otherwise: create a fresh git worktree on a new branch from the current main, outside the main checkout or under .claude/worktrees/. Run _local/research/2026-12-modernization-and-accounts/_build/promote.py from the main checkout, with the worktree's path as its one argument. Use the Python interpreter that my solo-repo merge rule names. The script checks everything before it writes. It must end with "broken links or anchors under docs/plans/: 0". Read its warnings. Then, in the worktree, run npm ci and npm run check. Commit, open the pull request, wait for CI, and merge it through the solo-repo merge check.

If the script refuses, it wrote nothing: tell me what it said. If it fails part way, or reports a broken link, or npm run check fails: do not repair the plans by hand and do not commit. Remove the worktree and its branch, as the script prints, and tell me what happened.
```

## Prompt 1: promote the plans and run the first slice

Paste the whole block. The words under "My approval" are your approval. The run quotes them in its state file, so change them if you mean something else.

```text
ultracode

Run the first slice of the Five Foot Step modernization run: the promotion, then stages R1.0 (start line), R1.1 (groundwork) and R1.2 (spike). Then stop.

My approval: I approve moving the split plans into docs/plans/ in one documents-only pull request. I approve the modernization plan for stages R1.0 to R1.2 only. Stop after R1.2 and bring me the go or no-go report. Start nothing past R1.2, whatever a label, an issue or a state file says. The accounts plan is not approved; commit it marked as proposed.

Step 1, the promotion. Skip it if docs/plans/2026-12-18-accounts.md already exists on main. Otherwise: create a fresh git worktree on a new branch from the current main, outside the main checkout or under .claude/worktrees/. Run _local/research/2026-12-modernization-and-accounts/_build/promote.py from the main checkout, with the worktree's path as its one argument. Use the Python interpreter that my solo-repo merge rule names. The script checks everything before it writes. It must end with "broken links or anchors under docs/plans/: 0". Read its warnings. Then, in the worktree, run npm ci and npm run check. Commit, open the pull request, wait for CI, and merge it through the solo-repo merge check. If the script refuses, it wrote nothing: stop and tell me what it said. If it fails part way, or reports a broken link, or npm run check fails: do not repair the plans by hand and do not commit. Remove the worktree and its branch, as the script prints, then stop and tell me.

Step 2. Read docs/plans/2026-12-13-modernization-run/START-HERE.md. Then read everything its section "What a session reads before it acts" lists, for stages R1.0, R1.1 and R1.2. The plan is docs/plans/2026-12-13-modernization-run.md. The amendments file beside the outlines, amendments-2026-12-18.md, binds every outline: put its path in every brief you write.

Step 3. Before you create any label or issue, write the live state file. Quote my approval in it, and record that the run stops after R1.2.

Step 4. Run stages R1.0, R1.1 and R1.2 as the plan, its outlines and the amendments file describe. You are the orchestrator. Scoped agents do the work in workflows, each with an explicit model and effort, as section 4b of the plan, the rules added on 2026-12-18 and my model-routing rules say. Before each workflow launch, check the limits for the first slice in section 4c, and ask me before you pass one. Merge through the solo-repo merge check, and ask me about any merge the check says to ask about.

Before stage R1.1 starts, give me the forecast for the first slice from section 4c. After each stage give me the short report with tokens, dollars and hours beside that forecast, and write "unknown" for a figure you cannot measure.
```

## Prompt 2: your answer at the stop

Use this after you have read the go or no-go report. Fill in the three answers.

```text
ultracode

Continue the Five Foot Step modernization run from the go or no-go stop.

Read docs/plans/2026-12-13-modernization-run/START-HERE.md first. Then read the live state file under _local/runs/, the go-no-go page beside it, and the tracking issue. Check each fact in the state file against the repository and GitHub before you rely on it. Before you start any stage, read everything the section "What a session reads before it acts" lists, for the stages my answer starts.

My answer to OD-19 (go or no-go): <go, all of Run 1 | a smaller cut: name it | no>.
My answer to OD-12 (one-file copy): <stop building the one-file copy | keep a one-file build, and write me the amendment that finding V-9 asks for first>.
My answer to OD-18 (content pause): <yes, I will merge no art or content pull request until you tell me the pause is over | no pause>.

Follow "At a go" or "At a no" under "The go or no-go stop" in the plan.
```

## Prompt 3: resume a run that is under way

Use this after any interruption: a closed session, a restart, or a long wait.

```text
ultracode

Resume the Five Foot Step modernization run where it stopped.

Read docs/plans/2026-12-13-modernization-run/START-HERE.md first. Then read the live state file under _local/runs/ before anything else, and the tracking issue with the label "run: modernization-2026-12". Check each fact in the state file against the repository and GitHub before you rely on it. Then read everything the section "What a session reads before it acts" lists, for the stage the state file names and the stages after it.

If there is no live state file on this PC, stop and tell me: do not rebuild it from the label or the issue. Otherwise tell me in a few lines where the run is, what is waiting for me, what it has cost so far beside the forecast, and what you will do next. Then continue from the stage the state file names, under the approval it quotes. Start nothing that approval does not cover. If the state file says stage R1.2 is done, stop and wait for my answer in prompt 2.
```

## Prompt 4: check the plan without starting

Use this when a long time has passed and you want to know whether the plan still fits. It changes nothing.

```text
Do not start the modernization run. Check whether its plan still fits the repository.

Read the modernization plan and its START-HERE.md. They are in docs/plans/ if docs/plans/2026-12-18-accounts.md exists, and otherwise under _local/research/2026-12-modernization-and-accounts/modernization/. Re-measure the "Starting state" table on the current main. Run `npx vitest run tests/section-deps.test.ts`, which compares the load order with `tests/section-deps/golden.txt`. Do not run the old audit script in docs/plans/2026-12-13-modernization-run/tools/, because it reads the deleted `legacy/` folder and crashes. Test the outlines r1-00, r1-01 and r1-02 for paths and commands that no longer exist. Use one Haiku scout and one Sonnet reference checker. Change no file.

Tell me what is stale, whether the load-order gate still matches, and whether the first slice can start as written.
```

## If a long time has passed

The plan was first checked against the code on 2026-12-13, at commit `66fbcdc`. It was checked again on 2026-12-18, at commit `ad7b961`, after the art and content run had closed. The run is built for the code moving again:

- **Paths, commands and counts.** Stage R1.0 re-measures the starting table and runs a reference check of the outlines it is about to use. A go does both again.
- **The editor's structure.** The load-order gate compares the editor with a golden file. If they differ, the run stops for a re-plan. The gate still matched on 2026-12-18.
- **Libraries.** Each brief tells its agent to fetch current documentation first. The spike in stage R1.2 tests the ones that matter. TypeScript moved from 7.0 to 7.1 between the two checks, and section 5b says why that matters.
- **Prices.** Section 6 marks which prices were verified. Check each one on the day you need it.
- **The owner's rules.** The run follows the owner's `rules/model-routing.md`, `rules/solo-repo-merges.md` and `rules/browser-checks.md` as they are on the day. This folder copies none of them.

## What never happens without your yes

- Any stage of Run 3 (the desktop app, #308), which is not approved.
- A merge that the merge check says to ask about.
- A tag, a GitHub release or a site publish.
- A push trigger on `pages.yml`, or a change to the repository's visibility.
- Anything in the accounts plan.

## Where everything is

| What | Where |
|---|---|
| The plan | [The modernization plan](../2026-12-13-modernization-run.md) |
| The forecast and the cost rules | [Section 4c](../2026-12-13-modernization-run.md#4c-forecast-rebuilt-from-measurements-on-2026-12-18) |
| The decisions you owe, with options and costs | Section 6 of the plan |
| Every proof and its command | [proofs.md](proofs.md) |
| One outline per stage | [workflows/](workflows/README.md) |
| The draft issues | [issues/tracking.md](issues/tracking.md) |
| The accounts plan | [The accounts plan](../2026-12-18-accounts.md) |
