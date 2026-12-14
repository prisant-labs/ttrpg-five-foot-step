# Start here: the modernization run

This file is how to pick the modernization run up again, whenever that is. It holds pointers and prompts only. Every number, estimate and rule lives in [the plan](../2026-12-13-modernization-run.md), so nothing here can drift out of step with it.

**As of 2026-12-14:** the plan is written and reviewed. The owner has not approved it. Nothing has started, and no start date is set.

## How to tell where the run is

Check these three, in order. The first one that exists tells you.

1. **The live state file**, `_local/runs/<date>-modernization/state.md`. If it exists, the run has started on this PC. Use prompt 3.
2. **The tracking issue.** Search the repository's issues for the label `run: modernization-2026-12`. If the label or the issue exists, the run has started. Use prompt 3.
3. **The plan's row** in [docs/plans/README.md](../README.md). If it still says "Proposed, not approved", nothing has started. Use prompt 1.

## Before you paste a prompt

1. **The plan files are committed on `main`.** Run `git status --short docs/plans`. It should print nothing. Stage R1.0 (start line) checks this, and stops if the plan is not committed.
2. **You know the state of #103 (art and content run).** The run waits for it to close, unless you say otherwise in the prompt.
3. **The session runs Opus**, in this repository's folder. The plan was written for Opus as the orchestrator.
4. **You have read five parts of the plan.** They are "Outcome", section 1 (before and after), the budget table in section 4b (hours and tokens), [the go or no-go stop](../2026-12-13-modernization-run.md#the-go-or-no-go-stop-after-r12) and section 6 (decisions and costs).

## What a session reads before it acts

Prompts 1, 2 and 3 point here. A session reads these whole, in this order, before it starts or continues any stage.

1. In [the plan](../2026-12-13-modernization-run.md): "Ground rules", "Starting state" with "The load-order measurement", section 4.1 (rules every stage follows), section 4b (orchestration, the budget table, and the rules on reporting and on problems found along the way) and section 7 (tracking and reporting).
2. In the plan: each stage that is about to run, and "The go or no-go stop (after R1.2)".
3. [workflows/README.md](workflows/README.md): the rules of the run and the shape of a brief.
4. [proofs.md](proofs.md): every proof and its command.
5. [state.md](state.md): the template of the live state file, and the reporting promises.
6. The outline in [workflows/](workflows/README.md) for each stage that is about to run.
7. When the run is under way: the live state file under `_local/runs/`, then the tracking issue.

## What the run does first, and where it stops

The run starts with a **first slice** of three stages: R1.0 (start line), R1.1 (groundwork) and R1.2 (spike). Then it stops and brings you a go or no-go report with measured costs. You decided this on 2026-12-14. Nothing past R1.2 starts without your answer.

The first slice is built to stand alone. If you answer "no", the repository keeps better tests, and nothing needs undoing.

## Prompt 1: start the first slice

Fill in the line about #103, then paste the whole block. The words under "My approval" are your approval. The run quotes them in its state file, so change them if you mean something else.

```text
ultracode

Run the first slice of the Five Foot Step modernization run: stages R1.0 (start line), R1.1 (groundwork) and R1.2 (spike).

Read docs/plans/2026-12-13-modernization-run/START-HERE.md first. Then read everything its section "What a session reads before it acts" lists, for stages R1.0, R1.1 and R1.2. The plan is docs/plans/2026-12-13-modernization-run.md.

My approval: I approve the modernization plan for stages R1.0 to R1.2 only. Stop after R1.2 and bring me the go or no-go report. Start nothing past R1.2.

The art and content run, issue #103: <it is closed | it is still open, and I override the wait: start anyway>.

You are the orchestrator. Scoped agents do the work, each with an explicit model, as section 4b of the plan and my model-routing rules say. Merge through the solo-repo merge check, and ask me about any merge the check says to ask about.
```

## Prompt 2: your answer at the stop

Use this after you have read the go or no-go report. Fill in the three answers.

```text
ultracode

Continue the Five Foot Step modernization run from the go or no-go stop.

Read docs/plans/2026-12-13-modernization-run/START-HERE.md first. Then read the live state file under _local/runs/, the go-no-go page beside it, and the tracking issue. Check each fact in the state file against the repository and GitHub before you rely on it. Before you start any stage, read everything the section "What a session reads before it acts" lists, for the stages my answer starts.

My answer to OD-19 (go or no-go): <go, all of Run 1 | a smaller cut: name it | no>.
My answer to OD-12 (one-file copy): <stop building the one-file copy | keep a one-file build>.
My answer to OD-18 (content pause): <yes, I will merge no art or content pull request until you tell me the pause is over | no pause>.

Follow "At a go" or "At a no" under "The go or no-go stop" in the plan.
```

## Prompt 3: resume a run that is under way

Use this after any interruption: a closed session, a restart, or a long wait.

```text
ultracode

Resume the Five Foot Step modernization run where it stopped.

Read docs/plans/2026-12-13-modernization-run/START-HERE.md first. Then read the live state file under _local/runs/ before anything else, and the tracking issue with the label "run: modernization-2026-12". Check each fact in the state file against the repository and GitHub before you rely on it. Then read everything the section "What a session reads before it acts" lists, for the stage the state file names and the stages after it.

Tell me in a few lines where the run is, what is waiting for me, and what you will do next. Then continue from the stage the state file names, under the approval it quotes. Start nothing that approval does not cover.
```

## Prompt 4: check the plan without starting

Use this when a long time has passed and you want to know whether the plan still fits. It changes nothing.

```text
Do not start the modernization run. Check whether its plan still fits the repository.

Read docs/plans/2026-12-13-modernization-run/START-HERE.md. Re-measure the "Starting state" table of docs/plans/2026-12-13-modernization-run.md on the current main. Run the load-order audit in the plan's tools folder with --gate, and compare its output with the golden file beside it. Test the outlines r1-00, r1-01 and r1-02 for paths and commands that no longer exist. Use one Haiku scout and one Sonnet reference checker. Change no file.

Tell me what is stale, whether the load-order gate still matches, and whether the first slice can start as written.
```

## If a long time has passed

The plan was checked against the code on 2026-12-13, at commit `66fbcdc`. Content work has moved the code since, and it will move it again. The run is built for that:

- **Paths, commands and counts.** Stage R1.0 re-measures the starting table and runs a reference check of the outlines it is about to use. A go does both again.
- **The editor's structure.** The load-order gate compares the editor with a golden file. If they differ, the run stops for a re-plan. That is the signal that the plan no longer fits. The gate was narrowed on 2026-12-14, after one day of content work set it off for a harmless reason.
- **Libraries.** The facts about Vite, TypeScript, Tauri, Supabase and three.js were read on 2026-12-13. Each brief tells its agent to fetch current documentation first. The spike in stage R1.2 tests the ones that matter.
- **Prices.** Section 6 marks which prices were verified. Check each one on the day you need it.
- **The owner's rules.** The run follows the owner's `rules/model-routing.md`, `rules/solo-repo-merges.md` and `rules/browser-checks.md` as they are on the day. This folder copies none of them.

## What never happens without your yes

- Any stage past R1.2, before your answer at the stop.
- A merge that the merge check says to ask about.
- A tag, a GitHub release or a site publish.
- A push trigger on `pages.yml`, or a change to the repository's visibility.

## Where everything is

| What | Where |
|---|---|
| The plan | [2026-12-13-modernization-run.md](../2026-12-13-modernization-run.md) |
| The decisions you owe, with options and costs | Section 6 of the plan |
| What only you can set up, before Run 2 | [owner-setup-checklist.md](owner-setup-checklist.md) |
| Every proof and its command | [proofs.md](proofs.md) |
| One outline per stage | [workflows/](workflows/README.md) |
| The draft issues | [issues/tracking.md](issues/tracking.md) |
| A map of this folder | [README.md](README.md) |
